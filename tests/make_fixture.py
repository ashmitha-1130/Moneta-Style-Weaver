"""Create a synthetic software-test-only catalogue; never use for trend claims."""
import sys, shutil
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np, pandas as pd
from PIL import Image
target=Path(sys.argv[1]).resolve()
target.parent.mkdir(parents=True,exist_ok=True)
with TemporaryDirectory() as tmp:
    root=Path(tmp)
    (root/'SYNTHETIC_TEST_DATA.txt').write_text('SYNTHETIC TEST DATA',encoding='utf-8')
    (root/'images').mkdir()
    rng=np.random.default_rng(42); n=1000
    pd.DataFrame({'id':range(n),'year':np.repeat([2010,2011,2012,2013,2014],200),'baseColour':np.resize(['Black','White','Blue','Pink','Brown','Grey'],n),'articleType':np.resize(['Tshirt','Shirt','Jeans'],n),'productDisplayName':'SYNTHETIC TEST FIXTURE','image_path':[f'images/{i}.jpg' for i in range(n)]}).to_csv(root/'cleaned_styles.csv',index=False)
    f=rng.normal(size=(n,1024)).astype('float32'); f/=np.linalg.norm(f,axis=1,keepdims=True); np.save(root/'clip_features.npy',f)
    for i in range(n): Image.new('RGB',(40,40),(i%256,0,0)).save(root/f'images/{i}.jpg')
    shutil.make_archive(str(target.with_suffix('')),'zip',root)
print(target)
