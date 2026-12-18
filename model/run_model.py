"""Adapter only. The original pipeline and its algorithms are unchanged."""
import os, sys, zipfile
from pathlib import Path
import style_weaver as model
root=Path(__file__).resolve().parents[1]
job=Path(sys.argv[1]).resolve()
model.CATALOGUE_ZIP=Path(os.environ.get('SW_CATALOGUE_ZIP',str(root/'inputs'/'Style_Weaver_Final.zip'))).resolve()
model.SOCIAL_ZIP=Path(os.environ.get('SW_SOCIAL_ZIP',str(root/'inputs'/'fashion_posts.zip'))).resolve()
model.OUTPUT_DIR=job/'results'
model.TARGET_SIZE=int(os.environ.get('SW_TARGET_SIZE','1500'))
model.USE_SOCIAL=os.environ.get('SW_USE_SOCIAL','true').lower()=='true'
model.CATALOGUE_RIGHTS=os.environ.get('SW_CATALOGUE_RIGHTS','')
model.CATALOGUE_PRIVACY_REVIEWED=os.environ.get('SW_CATALOGUE_PRIVACY_REVIEWED','false').lower()=='true'
model.SOCIAL_SOURCE=os.environ.get('SW_SOCIAL_SOURCE','')
model.SOCIAL_RIGHTS=os.environ.get('SW_SOCIAL_RIGHTS','')
model.SOCIAL_PRIVACY_REVIEWED=os.environ.get('SW_SOCIAL_PRIVACY_REVIEWED','false').lower()=='true'
model.run_pipeline()
with zipfile.ZipFile(job/'Style_Weaver_Results.zip','w',zipfile.ZIP_DEFLATED) as archive:
    for file in sorted(model.OUTPUT_DIR.rglob('*')):
        rel=file.relative_to(model.OUTPUT_DIR)
        if file.is_file() and not rel.parts[0].startswith('_'):
            archive.write(file,rel.as_posix())
print('Results archive ready', flush=True)
