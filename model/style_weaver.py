"""Style Weaver: catalogue-first fallback, optional real-social hybrid."""
from pathlib import Path
import time, json, re, zipfile, shutil, hashlib, html
from collections import Counter
import numpy as np
import pandas as pd
from PIL import Image, ImageOps
from sklearn.decomposition import PCA
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.linear_model import LinearRegression
from threadpoolctl import threadpool_limits

ROOT=Path('/content')
CATALOGUE_ZIP=ROOT/'Style_Weaver_Final.zip'
SOCIAL_ZIP=ROOT/'fashion_posts.zip'
OUTPUT_DIR=ROOT/'style_weaver_results'
TARGET_SIZE=3000
MIN_WINDOW=30
SEED=42
CATALOGUE_RIGHTS=''  # actual checked terms, not a made-up licence
CATALOGUE_PRIVACY_REVIEWED=False
SOCIAL_SOURCE=''
SOCIAL_RIGHTS=''
SOCIAL_PRIVACY_REVIEWED=False
USE_SOCIAL=True
MODEL='openai/clip-vit-base-patch32'
COLOURS={'Black':'#222222','White':'#FFFFFF','Blue':'#2563EB','Navy Blue':'#172554','Red':'#DC2626','Green':'#16A34A','Grey':'#808080','Gray':'#808080','Pink':'#FFC0CB','Purple':'#800080','Yellow':'#FACC15','Orange':'#FFA500','Brown':'#795548','Beige':'#D6C4A8','Cream':'#FFFDD0','Maroon':'#800000','Olive':'#808000','Teal':'#008080','Silver':'#C0C0C0','Gold':'#FFD700','Peach':'#FFDAB9','Turquoise Blue':'#40E0D0','Khaki':'#C3B091','Magenta':'#FF00FF','Mustard':'#D4A017','Tan':'#D2B48C','Off White':'#FAF9F6','Lavender':'#E6E6FA','Charcoal':'#36454F','Coffee Brown':'#6F4E37','Rust':'#B7410E','Lime Green':'#32CD32','Sea Green':'#2E8B57'}
SPAM={'f4f','l4l','followme','followforfollow','likeforlike','like4like','follow4follow','spam','freemoney','gainfollowers','followback','sub4sub'}

def text(s):
    if pd.isna(s): return ''
    s=re.sub(r'[\w.+-]+@[\w.-]+\.\w+|https?://\S+|www\.\S+|@\w+','',str(s))
    return re.sub(r'\s+',' ',s).strip()

def tags(s):
    if pd.isna(s): return ''
    return ' '.join('#'+w for w in dict.fromkeys(re.findall(r'\w+',str(s).lower())) if w not in SPAM and not w.isdigit() and len(w)<=40)

def extract(path, dest):
    dest=dest.resolve(); dest.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(path) as z:
        for i in z.infolist():
            if not (dest/i.filename).resolve().is_relative_to(dest) or ((i.external_attr>>16)&0o170000)==0o120000: raise ValueError('Unsafe ZIP entry')
        z.extractall(dest)

def image_path(base,p):
    q=(base/str(p)).resolve()
    if not q.is_relative_to(base.resolve()): raise ValueError('Unsafe path')
    return q

def clean_images(d,base,kind):
    import imagehash
    import cv2
    dest=OUTPUT_DIR/kind; dest.mkdir(parents=True,exist_ok=True)
    rows=[]; rejects=[]; exact=set(); near=[]
    for row in d.sample(frac=1,random_state=SEED).to_dict('records'):
        if len(rows)>=TARGET_SIZE: break
        try:
            src=image_path(base,row['image_path'])
            h=hashlib.sha256(src.read_bytes()).hexdigest()
            if h in exact: raise ValueError('exact duplicate')
            with Image.open(src) as im: im=ImageOps.exif_transpose(im).convert('RGB'); im.load()
            if min(im.size)<40: raise ValueError('low resolution')
            if cv2.Laplacian(cv2.cvtColor(np.asarray(im),cv2.COLOR_RGB2GRAY),cv2.CV_64F).var()<15: raise ValueError('potential blur')
            ph=int(str(imagehash.phash(im)),16)
            if any((ph^p).bit_count()<=3 for p in near): raise ValueError('near duplicate')
            im.thumbnail((384,384)); name=f'{kind}/{len(rows)}.jpg'; im.save(OUTPUT_DIR/name,quality=90)
            exact.add(h); near.append(ph)
            row['image_path']=name; rows.append(row)
        except (OSError,ValueError,TypeError) as e: rejects.append({'reason':str(e) if isinstance(e,ValueError) else type(e).__name__})
    pd.DataFrame(rejects,columns=['reason']).to_csv(OUTPUT_DIR/f'{kind}_rejections.csv',index=False)
    if len(rows)<1000: raise ValueError(f'Only {len(rows)} valid {kind} records; at least 1000 required')
    return pd.DataFrame(rows).reset_index(drop=True)

def load_catalogue():
    if CATALOGUE_ZIP.is_file():
        base=OUTPUT_DIR/'_catalogue_input'; extract(CATALOGUE_ZIP,base)
        m=list(base.rglob('cleaned_styles.csv'))
        if len(m)!=1: raise ValueError('Expected one cleaned_styles.csv in original ZIP')
        d=pd.read_csv(m[0]); f=np.load(m[0].parent/'clip_features.npy',allow_pickle=False)
        if f.shape!=(len(d),1024) or not np.isfinite(f).all() or not d.id.is_unique: raise ValueError('Catalogue feature/metadata mismatch')
        if not np.allclose(np.linalg.norm(f,axis=1),1,atol=.02): raise ValueError('Unexpected CLIP vector format')
        dest=OUTPUT_DIR/'catalogue_images'; dest.mkdir(exist_ok=True)
        keep=[]; paths=[]
        for i,p in enumerate(d.image_path):
            try:
                with Image.open(image_path(m[0].parent,p)) as im:
                    im.load(); im.convert('RGB').save(dest/f'{i}.jpg',quality=90)
                keep.append(i); paths.append(f'catalogue_images/{i}.jpg')
            except (OSError,ValueError): continue
        d=d.iloc[keep].reset_index(drop=True); f=f[keep]; d['image_path']=paths
        if len(d)<1000: raise ValueError('Fewer than 1000 valid cached images')
        return d,f,True
    print('Original ZIP not found; obtaining the official small catalogue via KaggleHub.')
    import kagglehub
    base=Path(kagglehub.dataset_download('paramaggarwal/fashion-product-images-small'))
    csv=next(base.rglob('styles.csv'))
    d=pd.read_csv(csv,on_bad_lines='skip')
    d=d.dropna(subset=['id','year','baseColour','articleType']).drop_duplicates('id').copy()
    d=d[d.masterCategory.isin(['Apparel','Footwear','Accessories'])]
    imgs={x.stem:x for x in base.rglob('*.jpg')}
    d['image_path']=d.id.map(lambda x:str(imgs[str(x)].relative_to(base)) if str(x) in imgs else None)
    d=d.dropna(subset=['image_path'])
    d['model_text']=d.productDisplayName.map(text).str.cat(d.articleType.map(text),sep=' ').str.cat(d.baseColour.map(text),sep=' ')
    d['derived_tags']=d.articleType.map(tags).str.cat(d.baseColour.map(tags),sep=' ')
    d=clean_images(d,base,'catalogue_images')
    return d,None,False

def load_social():
    if not USE_SOCIAL or not SOCIAL_ZIP.is_file(): return None,'No social archive supplied; running catalogue-only.'
    if not (SOCIAL_SOURCE.strip() and SOCIAL_RIGHTS.strip() and SOCIAL_PRIVACY_REVIEWED):
        return None,'Social archive present but source, permission or privacy review missing; not processed.'
    base=OUTPUT_DIR/'_social_input'; extract(SOCIAL_ZIP,base)
    m=list(base.rglob('posts.csv'))
    if len(m)!=1: raise ValueError('Social ZIP must contain one posts.csv')
    d=pd.read_csv(m[0],dtype={'id':str})
    needed={'id','image_path','caption','hashtags','timestamp'}
    if not needed.issubset(d): raise ValueError('Missing social fields: '+str(needed-set(d)))
    # Inputs must be real ISO dates, never reconstructed catalogue dates.
    raw=d.timestamp.astype(str); d=d[raw.str.match(r'^\d{4}-\d{2}-\d{2}')].copy()
    d['timestamp']=pd.to_datetime(d.timestamp,errors='coerce',utc=True,format='mixed')
    d=d.dropna(subset=['id','image_path','timestamp']).drop_duplicates('id').copy()
    d['model_text']=d.caption.map(text)
    d['derived_tags']=d.hashtags.map(tags)
    d=d[(d.model_text!='') | (d.derived_tags!='')]
    d=clean_images(d,m[0].parent,'social_images')
    if ((d.model_text!='') & (d.derived_tags!='')).sum()<1000: raise ValueError('Need 1000 posts with both real caption and hashtags')
    d['month']=d.timestamp.dt.tz_localize(None).dt.to_period('M').astype(str)
    return d,'Authorized social archive loaded.'

def embed(d, social):
    import torch
    from transformers import CLIPModel, CLIPProcessor
    import torch.nn.functional as F
    dev='cuda' if torch.cuda.is_available() else 'cpu'
    model=CLIPModel.from_pretrained(MODEL).to(dev).eval()
    proc=CLIPProcessor.from_pretrained(MODEL)
    vocab={'baseColour':['Black','White','Blue','Navy Blue','Red','Green','Grey','Pink','Purple','Yellow','Orange','Brown','Beige','Olive'], 'articleType':['shirt','dress','trousers','jacket','skirt','knitwear','sportswear','suit','coat','shorts','jeans'], 'pattern':['striped','floral','plain solid','checked','polka dot','graphic print'], 'texture':['denim','knitted','leather','linen','silk','cotton'], 'style':['minimalist','streetwear','formal','casual','athletic','vintage','bohemian']}
    banks={}; values={k:[] for k in vocab}; feats=[]; alignment=[]
    with torch.inference_mode():
        for k,opts in vocab.items():
            inp=proc(text=[f'a fashion outfit with {v} clothing' for v in opts],padding=True,return_tensors='pt').to(dev)
            out=model.get_text_features(**inp)
            if not torch.is_tensor(out):
                # New Transformers releases expose the projected pooled output.
                out=out.pooler_output
            banks[k]=F.normalize(out,dim=-1)
        for start in range(0,len(d),32):
            b=d.iloc[start:start+32]
            ims=[]
            for p in b.image_path:
                with Image.open(OUTPUT_DIR/p) as im: ims.append(im.convert('RGB'))
            txt=(b.model_text.fillna('')+' '+b.derived_tags.fillna('')).tolist()
            inputs=proc(images=ims,text=txt,padding=True,truncation=True,return_tensors='pt').to(dev)
            out=model(**inputs); a=F.normalize(out.image_embeds,dim=-1); t=F.normalize(out.text_embeds,dim=-1)
            feats.append(torch.cat([a,t],dim=1).cpu().numpy()/np.sqrt(2)); alignment.extend((a*t).sum(1).cpu().tolist())
            for k,bank in banks.items(): values[k].extend([vocab[k][i] for i in (a@bank.T).argmax(1).cpu().tolist()])
            if start%320==0: print('CLIP',start,'/',len(d))
    for k,v in values.items():
        if social or k not in d: d[k]=v
    d['image_text_cosine']=alignment
    return np.vstack(feats)

def fit(f):
    p=PCA(n_components=min(50,len(f)-1,f.shape[1]),random_state=SEED)
    x=p.fit_transform(f); scores={}; models={}
    for k in range(2,min(13,len(x))):
        m=KMeans(n_clusters=k,n_init=5,random_state=SEED).fit(x)
        if 1<len(set(m.labels_))<len(x):
            scores[k]=silhouette_score(x,m.labels_,sample_size=min(1000,len(x)),random_state=SEED); models[k]=m
    if not scores: raise ValueError('No valid clustering')
    return p,models[max(scores,key=scores.get)],scores

def periods(d,social):
    d=d.copy()
    if social:
        q=d.timestamp.dt.tz_localize(None).dt.to_period('Q')
        d['period']=q.astype('int64'); d['period_label']=q.astype(str)
    else:
        d['period']=pd.to_numeric(d.year,errors='coerce'); d=d.dropna(subset=['period']).copy()
        d['period']=d.period.astype(int); d['period_label']=d.period.astype(str)
    return d

def windows(d,social):
    counts=d.groupby('period').size(); good=counts[counts>=MIN_WINDOW].index.tolist()
    if social:
        coverage=d.groupby('period').month.nunique()
        good=[p for p in good if coverage[p]==3]
        if len(good)<4 or max(good)-min(good)+1!=len(good) or max(good)!=d.period.max():
            raise ValueError('Need at least four consecutive eligible quarters including latest, all three months represented, >=30 posts per quarter. Use a complete historical cutoff.')
    if len(good)<4: raise ValueError('At least four adequately populated historical windows required')
    return sorted(good)

def forecast_clusters(d,target):
    hist=pd.crosstab(d.period,d.cluster,normalize='index').sort_index()
    x=hist.index.to_numpy().reshape(-1,1)
    w=pd.Series({c:max(0,LinearRegression().fit(x,hist[c]).predict([[target]])[0]) for c in hist})
    if w.sum()==0: w=hist.iloc[-1].copy()
    w=w/w.sum(); cur=hist.iloc[-1]; prev=hist.iloc[-2]
    r=pd.DataFrame({'cluster':w.index,'current_share':cur[w.index].values*100,'predicted_share':w.values*100,'historical_growth_pct':((cur-prev)/prev.replace(0,np.nan))[w.index].values*100})
    r['predicted_change_pp']=r.predicted_share-r.current_share
    r['status']=np.select([r.predicted_change_pp>1,r.predicted_change_pp< -1],['Rising','Falling'],default='Steady')
    return hist,w,r

def colour_scores(d,w):
    dist=pd.crosstab(d.cluster,d.baseColour,normalize='index')
    contrib=dist.mul(w.reindex(dist.index).fillna(0),axis=0)
    return contrib.sum().sort_values(ascending=False),contrib

def evaluate(d,f,good):
    rows=[]
    for target in good[3:]:
        tr=d.period.isin([g for g in good if g<target]).to_numpy(); te=d.period.eq(target).to_numpy()
        a=d.loc[tr].copy(); b=d.loc[te]
        p,m,s=fit(f[tr]); a['cluster']=m.labels_
        _,w,_=forecast_clusters(a,target)
        pred=colour_scores(a,w)[0].head(6).index.tolist()
        actual=b.baseColour.value_counts().head(6).index.tolist()
        baseline=a[a.period==a.period.max()].baseColour.value_counts().head(6).index.tolist()
        metric=lambda q:100*len(set(q)&set(actual))/len(actual)
        rows.append({'test_period':str(b.period_label.iloc[0]),'palette_accuracy':metric(pred),'baseline_accuracy':metric(baseline),'silhouette_score':s[m.n_clusters],'predicted':'; '.join(pred),'actual':'; '.join(actual)})
    return pd.DataFrame(rows)

def palette(d,w,fore):
    scores,c=colour_scores(d,w); rng=np.random.default_rng(SEED); counts=Counter()
    for _ in range(100):
        a=pd.concat([g.iloc[rng.integers(0,len(g),len(g))] for _,g in d.groupby('period')])
        counts.update(colour_scores(a,w)[0].head(6).index)
    rows=[]
    for name,score in scores.head(6).items():
        cl=c[name].idxmax(); r=fore.set_index('cluster').loc[cl]; style=d.loc[d.cluster==cl,'articleType'].mode().iloc[0]
        growth='unavailable (zero previous share)' if pd.isna(r.historical_growth_pct) else f'{r.historical_growth_pct:+.1f}%'
        rows.append(dict(colour=name,hex_code=COLOURS.get(name,'Unmapped'),cluster=int(cl),dominant_style=style,predicted_colour_share_pct=round(score*100,2),confidence_pct=counts[name],trend_status=r.status,explanation=f'{style} cluster {cl}: historical relative share change {growth}; predicted cluster share {r.current_share:.1f}% to {r.predicted_share:.1f}%.'))
    return pd.DataFrame(rows)

def run_pipeline():
    started=time.perf_counter(); logs=[]
    OUTPUT_DIR.mkdir(parents=True,exist_ok=True)
    # Never delete inputs, and remove previous generated outputs to avoid stale results.
    for path in OUTPUT_DIR.iterdir():
        if path.is_dir(): shutil.rmtree(path)
        else: path.unlink()
    def stage(n,fn):
        t=time.perf_counter(); print('START:',n)
        try:
            value=fn(); logs.append(dict(stage=n,status='Completed',seconds=round(time.perf_counter()-t,2))); return value
        except Exception as e:
            logs.append(dict(stage=n,status='Failed',seconds=round(time.perf_counter()-t,2),error=str(e))); raise
        finally: pd.DataFrame(logs).to_csv(OUTPUT_DIR/'pipeline_execution_report.csv',index=False)
    with threadpool_limits(limits=2):
        cat,cf,cached=stage('Catalogue validation',load_catalogue)
        if cf is None: cf=stage('Catalogue CLIP',lambda:embed(cat,False))
        social,note=stage('Optional social input',load_social)
        hybrid=social is not None
        print(note)
        if hybrid: d=social; f=stage('Social CLIP',lambda:embed(d,True))
        else: d=cat.copy(); f=cf.copy()
        d=d.reset_index(drop=True)
        # Exclude unmapped labels before fitting, preserve embedding order.
        keep=d.baseColour.isin(COLOURS).to_numpy() & d.articleType.notna().to_numpy()
        if not hybrid: keep &= pd.to_numeric(d.year,errors='coerce').notna().to_numpy()
        d=d.loc[keep].reset_index(drop=True); f=f[keep]
        if len(d)<1000: raise ValueError('Fewer than 1000 usable labelled images')
        d=periods(d,hybrid); good=windows(d,hybrid)
        ev=stage('Chronological backtests',lambda:evaluate(d,f,good))
        mask=d.period.isin(good).to_numpy()
        p,m,scores=stage('PCA and K-Means',lambda:fit(f[mask])); d['cluster']=m.predict(p.transform(f))
        temporal=d.loc[mask].copy()
        target=int(d.period.max())+1
        hist,w,fore=stage('Trend forecasting',lambda:forecast_clusters(temporal,target))
        pal=stage('Palette explanations',lambda:palette(temporal,w,fore))
        if not 5<=len(pal)<=8: raise ValueError('Not enough distinct mapped colour labels')
        matches=[]
        for c in sorted(d.cluster.unique()):
            q=f[d.cluster.to_numpy()==c].mean(0); q=q/max(np.linalg.norm(q),1e-12)
            for j in np.argsort(-(cf@q))[:3]:
                r=cat.iloc[j]; matches.append({'cluster':int(c),'image_path':r.image_path,'product_name':str(r.get('productDisplayName',r.articleType)),'similarity':float(cf[j]@q)})
        pd.DataFrame(matches).to_csv(OUTPUT_DIR/'catalogue_matches.csv',index=False)
        pal.to_csv(OUTPUT_DIR/'predicted_palette.csv',index=False); pal.to_json(OUTPUT_DIR/'predicted_palette.json',orient='records')
        fore.to_csv(OUTPUT_DIR/'cluster_forecast.csv',index=False)
        ev.to_csv(OUTPUT_DIR/'backtest_folds.csv',index=False)
        evaluation=pd.DataFrame([{'palette_accuracy':ev.palette_accuracy.mean(),'baseline_accuracy':ev.baseline_accuracy.mean(),'silhouette_score':scores[m.n_clusters],'selected_k':m.n_clusters,'folds':len(ev)}])
        evaluation.to_csv(OUTPUT_DIR/'evaluation_report.csv',index=False)
        pd.Series(scores,name='silhouette').to_csv(OUTPUT_DIR/'cluster_selection.csv')
        export_columns=['image_path','baseColour','articleType','pattern','texture','style','month','period_label','cluster','image_text_cosine']
        d[[c for c in export_columns if c in d]].to_csv(OUTPUT_DIR/'cleaned_styles.csv',index=False)
        hist.index=[str(pd.Period(ordinal=int(x),freq='Q')) for x in hist.index] if hybrid else hist.index
        (hist*100).to_csv(OUTPUT_DIR/'historical_trends.csv')
        if hybrid:
            monthly=(pd.crosstab(d.month,d.cluster,normalize='index')*100).reindex(pd.period_range(d.month.min(),d.month.max(),freq='M').astype(str))
            monthly.to_csv(OUTPUT_DIR/'monthly_trends.csv'); monthly.diff().to_csv(OUTPUT_DIR/'monthly_growth_pp.csv')
        summary=d.groupby('cluster').agg(product_count=('cluster','size'),dominant_style=('articleType',lambda x:x.mode().iloc[0]),dominant_colour=('baseColour',lambda x:x.mode().iloc[0])).reset_index()
        summary.to_csv(OUTPUT_DIR/'cluster_summary.csv',index=False)
        import joblib
        joblib.dump(p,OUTPUT_DIR/'pca_model.pkl'); joblib.dump(m,OUTPUT_DIR/'kmeans_model.pkl')
        pd.DataFrame([{'Metric':'Retained analysis images','Value':len(d)},{'Metric':'Missing image paths','Value':sum(not (OUTPUT_DIR/x).is_file() for x in d.image_path)},{'Metric':'Duplicate retained paths','Value':int(d.image_path.duplicated().sum())},{'Metric':'Finite feature rows','Value':int(np.isfinite(f).all(axis=1).sum())}]).to_csv(OUTPUT_DIR/'data_quality_report.csv',index=False)
        runtime=(time.perf_counter()-started)/60
        rights=bool(CATALOGUE_RIGHTS.strip() and CATALOGUE_PRIVACY_REVIEWED and (not hybrid or (SOCIAL_RIGHTS and SOCIAL_PRIVACY_REVIEWED)))
        statuses=[
          ('PASS','CLIP'+(' cached catalogue vectors' if cached else ' inference')+'; paired image/text features'),
          ('PASS' if hybrid else 'PARTIAL','Real paired posts' if hybrid else 'Catalogue text and metadata-derived tags only'),
          ('PASS','Automated callable stages and logs'),
          ('REVIEW' if not rights else 'ATTESTED','Verify source rights and personal details; operator attestation only'),
          ('PASS' if runtime<30 and (hybrid or not cached) else 'REVIEW',f'{runtime:.2f} min; '+('catalogue cache used; fresh social inference timed' if hybrid and cached else 'cache used: fresh end-to-end benchmark pending' if cached else 'fresh inference run')),
          ('PASS',f'K={m.n_clusters}; max silhouette among K=2..12; dense embeddings and efficient K-Means'),
          ('PASS' if hybrid else 'PARTIAL','Monthly real posts and quarterly forecast' if hybrid else 'Annual catalogue proxy; no actual post dates'),
          ('PASS','Six or fewer mapped colours (5–8); conditional bootstrap stability, not calibrated probability'),
          ('PASS' if hybrid or not cached else 'REVIEW','Heuristic blur/hash/missing-text/spam checks; cached catalogue validation checks only where reused'),
          ('PASS','Chronological palette backtest vs baseline; '+('CLIP-inferred colour labels' if hybrid else 'catalogue labels; annual proxy'))]
        audit=pd.DataFrame([{'constraint':i+1,'status':a,'evidence':b} for i,(a,b) in enumerate(statuses)])
        audit.to_csv(OUTPUT_DIR/'constraint_audit.csv',index=False)
        pd.DataFrame([{'runtime_minutes':runtime,'catalogue_count':len(cat),'analysis_count':len(d),'cached_catalogue':cached,'mode':'hybrid' if hybrid else 'catalogue'}]).to_csv(OUTPUT_DIR/'compute_report.csv',index=False)
        (OUTPUT_DIR/'data_sources.txt').write_text('Catalogue: https://github.com/PodarMoneta/CODECRUX-Round2\nhttps://www.kaggle.com/datasets/paramaggarwal/fashion-product-images-small\nCatalogue rights: '+(CATALOGUE_RIGHTS or 'Not verified')+'\nSocial source: '+(SOCIAL_SOURCE if hybrid else 'Not used')+'\nSocial rights: '+(SOCIAL_RIGHTS if hybrid else 'Not applicable')+'\nModel: https://huggingface.co/openai/clip-vit-base-patch32\n'+note)
        label=str(pd.Period(ordinal=target,freq='Q')) if hybrid else str(target)
        cards=''.join('<article><div class="swatch" style="background:'+r.hex_code+'"></div><h3>'+html.escape(r.colour)+'</h3><p>'+r.hex_code+' · Stability '+str(r.confidence_pct)+'%</p><p>'+html.escape(r.explanation)+'</p></article>' for r in pal.itertuples())
        groups=''
        for c in summary.itertuples():
            photos=''.join('<img src="'+html.escape(x['image_path'])+'">' for x in matches if x['cluster']==c.cluster)
            trend=fore.set_index('cluster').loc[c.cluster,'status'] if c.cluster in fore.cluster.values else 'Unknown'
            groups+=f'<article><h3>{html.escape(c.dominant_colour)} {html.escape(c.dominant_style)} · {trend}</h3>{photos}</article>'
        import matplotlib.pyplot as plt
        chart=monthly if hybrid else hist*100
        ax=chart.plot(figsize=(12,5)); ax.set_ylabel('Cluster share (%)'); ax.figure.tight_layout(); ax.figure.savefig(OUTPUT_DIR/'trends.png'); plt.close(ax.figure)
        (OUTPUT_DIR/'dashboard.html').write_text('<!doctype html><meta charset="utf-8"><title>Style Weaver</title><style>body{font:16px system-ui;margin:32px;background:#f5f5f0;color:#24352d}main{max-width:1250px;margin:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}article{background:white;border:1px solid #ddd;border-radius:12px;padding:14px}.swatch{height:100px;border-radius:8px}img{max-width:100%}article img{width:30%;height:95px;object-fit:contain}table{border-collapse:collapse;background:white}td,th{padding:9px;border:1px solid #ddd}</style><main><h1>Style Weaver · '+('Hybrid' if hybrid else 'Catalogue prototype')+'</h1><p>'+html.escape(note)+' Forecast target: '+label+' (historical, not current-season forecast).</p><h2>Predicted palette</h2><div class="grid">'+cards+'</div><h2>Style clusters and catalogue examples</h2><div class="grid">'+groups+'</div><h2>Historical trends</h2><img src="trends.png"><h2>Evaluation</h2>'+evaluation.to_html(index=False)+'<h2>Constraint audit</h2>'+audit.to_html(index=False)+'<p>Stability is conditional bootstrap selection frequency. No fake timestamps or captions. Review rights before sharing images.</p></main>',encoding='utf-8')
        for work in ['_catalogue_input','_social_input']:
            if (OUTPUT_DIR/work).exists(): shutil.rmtree(OUTPUT_DIR/work)
        print(audit.to_string(index=False))
        if not hybrid: print('Catalogue prototype: 2 and 7 remain partial. Full compliance not established.')
        return d,pal,evaluation,fore

if __name__=='__main__':
    run_pipeline()
