"""Input checks shared by preflight and the local adapter. Standard library only."""
import ast
import csv
import importlib.util
import importlib.metadata
import io
import os
from pathlib import Path, PurePosixPath
import re
import stat
import struct
import sys
import unicodedata
import uuid
import zipfile

ROOT = Path(__file__).resolve().parents[1]
MIB = 1024**2
MARKER = 'SYNTHETIC_TEST_DATA.txt'


def check(condition):
    if not condition:
        raise ValueError('Invalid input or configuration')


def flag(name, default=False):
    value = os.getenv('SW_'+name, str(default)).lower()
    check(value in ('true', 'false'))
    return value == 'true'


def integer(name, default, minimum, maximum):
    text = os.getenv('SW_'+name) or str(default)
    check(text.isdecimal() and minimum <= int(text) <= maximum)
    return int(text)


def plain(path):
    return not path.is_symlink() and not getattr(path, 'is_junction', lambda: False)()


def job_path(raw, root=ROOT):
    path = Path(raw).absolute()
    base = root / 'runs'
    check(str(uuid.UUID(path.name)) == path.name and path.parent == base)
    check(plain(base) and plain(path) and path.is_dir() and path.resolve() == path)
    check(not (path/'results').exists() and plain(path/'results'))
    check(not (path/'Style_Weaver_Results.zip').exists())
    return path


def input_path(name, default):
    raw = os.getenv('SW_'+name+'_ZIP')
    path = Path(raw or ROOT/'inputs'/default).absolute()
    check(not str(path).startswith(('\\\\', '//')) and path.suffix.lower() == '.zip')
    check(all(plain(p) for p in [path, *path.parents]))
    check(not path.resolve().is_relative_to(ROOT/'runs'))
    check(path.is_file() or (not raw and not path.exists()))
    return path


def safe_name(name):
    check(len(name) <= 512)
    parts = name.removesuffix('/').split('/')
    check(len(parts) <= 16)
    for part in parts:
        check(part and not re.search(r'[\\:\x00-\x1f<>|"?*]|[. ]$', part))
        check(not re.match(r'^(con|prn|aux|nul|com\d|lpt\d)(\.|$)', part, re.I))
    return unicodedata.normalize('NFC', name.rstrip('/')).casefold()


def directory_limits(path):
    size = path.stat().st_size
    check(22 <= size <= integer('MAX_ARCHIVE_BYTES', 512*MIB, 22, 2048*MIB))
    with path.open('rb') as stream:
        check(stream.read(4) == b'PK\x03\x04')
        stream.seek(max(0, size-65557))
        tail = stream.read()
    offset = tail.rfind(b'PK\x05\x06')
    check(offset >= 0 and offset+22 <= len(tail))
    disk, start, count, total, length, pos, comment = struct.unpack_from('<4H2IH', tail, offset+4)
    check(not disk and not start and count == total and offset+22+comment == len(tail))
    check(count <= integer('MAX_ARCHIVE_ENTRIES', 20000, 1, 60000))
    check(length <= 8*MIB and pos+length+22+comment == size)
    return count


def features_header(stream, size):
    check(stream.read(6) == b'\x93NUMPY')
    version = stream.read(2)
    check(version in (b'\x01\x00', b'\x02\x00', b'\x03\x00'))
    length = int.from_bytes(stream.read(2 if version[0] == 1 else 4), 'little')
    check(0 < length <= 4096)
    header = ast.literal_eval(stream.read(length).decode('ascii').strip())
    check(isinstance(header, dict))
    rows, cols = header['shape']
    check(isinstance(rows, int) and 1000 <= rows <= 50000 and cols == 1024)
    dtype = header['descr']
    check(re.fullmatch(r'[<>=]f[248]', dtype))
    check(size == stream.tell()+rows*cols*int(dtype[-1]))
    return rows


def inspect_input(path, social=False, full=False):
    count = directory_limits(path)
    required = 'posts.csv' if social else 'cleaned_styles.csv'
    maximum = integer('MAX_EXPANDED_BYTES', 2048*MIB, 1, 4096*MIB)
    total = 0
    names = set()
    with zipfile.ZipFile(path) as archive:
        check(len(archive.infolist()) == count)
        for info in archive.infolist():
            name = safe_name(info.orig_filename)
            check(name not in names and not name.endswith(('.zip','.7z','.rar','.gz','.tar')))
            names.add(name)
            check(info.compress_type in (0,8) and not info.flag_bits & 1)
            check(stat.S_IFMT(info.external_attr >> 16) in (0, stat.S_IFREG, stat.S_IFDIR))
            total += info.file_size
            cap = 256*MIB if name.endswith('clip_features.npy') else 32*MIB
            check(total <= maximum and info.file_size <= min(cap, 200*max(1, info.compress_size)))
        entries = [n for n in archive.namelist() if PurePosixPath(n).name == required]
        check(len(entries) == 1)
        table = entries[0]
        base = PurePosixPath(table).parent
        if not social:
            features = str(base/'clip_features.npy')
            with archive.open(features) as stream:
                rows = features_header(stream, archive.getinfo(features).file_size)
        with archive.open(table) as raw, io.TextIOWrapper(raw, encoding='utf-8-sig', newline='') as source:
            reader = csv.DictReader(source)
            columns = {'id','image_path'} | ({'timestamp','caption','hashtags'} if social
                                             else {'year','baseColour','articleType'})
            check(columns.issubset(reader.fieldnames) and len(set(reader.fieldnames)) == len(reader.fieldnames))
            if full:
                valid = records = 0
                for row in reader:
                    records += 1
                    check(records <= 100000)
                    if row['image_path']:
                        rel = row['image_path'].replace('\\','/')
                        safe_name(rel)
                        valid += str(base/rel) in archive.NameToInfo
                check(valid >= 1000 and (social or records == rows))
        if full:
            check(archive.testzip() is None)
        return MARKER in archive.namelist()


def configuration(full=False):
    target = integer('TARGET_SIZE', 1500, 1000, 50000)
    catalogue = input_path('CATALOGUE', 'Style_Weaver_Final.zip')
    social = input_path('SOCIAL', 'fashion_posts.zip') if flag('USE_SOCIAL', True) else None
    eligible = bool(social and social.is_file() and os.getenv('SW_SOCIAL_SOURCE','').strip()
                    and os.getenv('SW_SOCIAL_RIGHTS','').strip() and flag('SOCIAL_PRIVACY_REVIEWED'))
    cached = catalogue.is_file()
    synthetic = cached and inspect_input(catalogue, full=full)
    if eligible:
        synthetic = inspect_input(social, social=True, full=full) or synthetic
    modules = ['numpy','pandas','PIL','sklearn','joblib','threadpoolctl','matplotlib']
    if not cached:
        modules.append('kagglehub')
    fresh = eligible or not cached
    if fresh:
        modules.extend(['imagehash','cv2','torch','transformers'])
    missing = [m for m in modules if importlib.util.find_spec(m) is None]
    if 'pandas' not in missing and importlib.metadata.version('pandas').startswith('3.'):
        missing.append('pandas==2.3.3 (bootstrap compatibility)')
    allowed = not fresh or flag('ALLOW_DOWNLOADS')
    for key in ('EXPORT_IMAGES','CATALOGUE_PRIVACY_REVIEWED','SOCIAL_PRIVACY_REVIEWED'):
        flag(key)
    status = dict(ready=allowed and not missing and sys.version_info >= (3,10),
                  python=sys.version.split()[0], target=target, missing=missing, synthetic=synthetic,
                  catalogue='Cached catalogue' if cached else 'No catalogue cache',
                  social='Social input configured' if eligible else 'Catalogue only')
    if not allowed:
        status['error'] = 'Supply cached inputs or explicitly enable downloads with SW_ALLOW_DOWNLOADS.'
    return status, catalogue, social, eligible
