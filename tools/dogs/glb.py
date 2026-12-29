"""最小限の GLB 書き出し。標準の glTF 2.0 なので、Blender などで開いて差し替えの下敷きにできる。"""
from __future__ import annotations
import json
import struct
import numpy as np

F32, U32, U16, U8, I16, I8 = 5126, 5125, 5123, 5121, 5122, 5120
DT = {F32: np.float32, U32: np.uint32, U16: np.uint16, U8: np.uint8, I16: np.int16, I8: np.int8}
NC = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class Glb:
    def __init__(self, generator='frank-chess tools'):
        self.j = {'asset': {'version': '2.0', 'generator': generator}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'materials': [], 'buffers': [{}]}
        self.bin = bytearray()

    def view(self, data: bytes, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def acc(self, arr, ctype=F32, normalized=False, target=None, minmax=False):
        a = np.asarray(arr)
        if a.ndim == 1:
            a = a[:, None]
        n = a.shape[1]
        raw = np.ascontiguousarray(a.astype(DT[ctype]))
        stride = raw.itemsize * n
        extra = {}
        if target == 34962 and stride % 4:  # 頂点属性は4バイト境界
            pad = 4 - stride % 4
            buf = np.zeros((len(raw), stride + pad), np.uint8)
            buf[:, :stride] = raw.view(np.uint8).reshape(len(raw), stride)
            vi = self.view(buf.tobytes(), target)
            self.j['bufferViews'][vi]['byteStride'] = stride + pad
        else:
            vi = self.view(raw.tobytes(), target)
        if minmax:
            extra = {'min': [float(x) for x in raw.min(0)], 'max': [float(x) for x in raw.max(0)]}
        self.j['accessors'].append({'bufferView': vi, 'componentType': ctype, 'count': len(raw), 'type': NC[n],
                                    **({'normalized': True} if normalized else {}), **extra})
        return len(self.j['accessors']) - 1

    def unit(self, arr, ctype, minmax=False):
        """-1..1 の値を整数で持つ頂点属性。法線や、小さなずれの容量を減らす"""
        for k in ('extensionsUsed', 'extensionsRequired'):
            if 'KHR_mesh_quantization' not in self.j.setdefault(k, []):
                self.j[k].append('KHR_mesh_quantization')
        return self.acc(np.round(np.clip(arr, -1, 1) * np.iinfo(DT[ctype]).max), ctype, True, target=34962, minmax=minmax)

    def image(self, data: bytes, mime):
        vi = self.view(data)
        self.j.setdefault('images', []).append({'bufferView': vi, 'mimeType': mime})
        self.j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}])
        src = len(self.j['images']) - 1
        if mime == 'image/webp':
            for k in ('extensionsUsed', 'extensionsRequired'):
                if 'EXT_texture_webp' not in self.j.setdefault(k, []):
                    self.j[k].append('EXT_texture_webp')
            self.j.setdefault('textures', []).append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': src}}})
        else:
            self.j.setdefault('textures', []).append({'source': src, 'sampler': 0})
        return len(self.j['textures']) - 1

    def material(self, **m):
        self.j['materials'].append(m)
        return len(self.j['materials']) - 1

    def sparse(self, n, at, values):
        """ほとんどが 0 の VEC3。at 番目だけに値を持つ"""
        v = np.asarray(values, np.float32)
        i = self.view(np.asarray(at, np.uint16).tobytes())
        w = self.view(v.tobytes())
        self.j['accessors'].append({'componentType': F32, 'count': n, 'type': 'VEC3',
                                    'min': [float(min(0, x)) for x in v.min(0)], 'max': [float(max(0, x)) for x in v.max(0)],
                                    'sparse': {'count': len(v), 'indices': {'bufferView': i, 'componentType': U16}, 'values': {'bufferView': w}}})
        return len(self.j['accessors']) - 1

    def prim(self, v, f, material, normal=None, uv=None, color=None, joints=None, weights=None, uv2=None, extra=None, ntype=F32):
        at = {'POSITION': self.acc(v, F32, target=34962, minmax=True)}
        if normal is not None:
            at['NORMAL'] = self.acc(normal, F32, target=34962) if ntype == F32 else self.unit(normal, ntype)
        if uv is not None:
            if uv.min() >= 0 and uv.max() <= 1:
                at['TEXCOORD_0'] = self.acc(np.round(uv * 65535), U16, True, target=34962)
            else:
                at['TEXCOORD_0'] = self.acc(uv, F32, target=34962)
        if uv2 is not None:
            at['TEXCOORD_1'] = self.acc(np.round(np.clip(uv2, 0, 1) * 65535), U16, True, target=34962)
        if color is not None:
            at['COLOR_0'] = self.acc(np.round(np.clip(color, 0, 1) * 255), U8, True, target=34962)
        if joints is not None:
            at['JOINTS_0'] = self.acc(joints, U8, target=34962)
            w = np.round(weights * 255).astype(np.int32)
            w[np.arange(len(w)), np.argmax(w, 1)] += 255 - w.sum(1)
            at['WEIGHTS_0'] = self.acc(w, U8, True, target=34962)
        for k, (a, ct, nz) in (extra or {}).items():
            at[k] = self.acc(a, ct, nz, target=34962)
        idx = np.asarray(f).ravel()
        ct = U16 if len(v) < 65535 else U32
        return {'attributes': at, 'indices': self.acc(idx, ct, target=34963), 'material': material}

    def mesh(self, name, prims):
        self.j['meshes'].append({'name': name, 'primitives': prims})
        return len(self.j['meshes']) - 1

    def node(self, **n):
        self.j['nodes'].append(n)
        return len(self.j['nodes']) - 1

    def animation(self, name, times, channels, extras=None):
        """channels: [(node, path, values, interpolation)]"""
        ti = self.acc(np.asarray(times, np.float32), F32, minmax=True)
        sam, ch = [], []
        for node, path, vals, interp in channels:
            v = np.asarray(vals, np.float32)
            if path == 'rotation':  # 16bit 正規化で容量を半分に
                raw = np.round(np.clip(v, -1, 1) * 32767).astype(np.int16)
                vi = self.view(raw.tobytes())
                self.j['accessors'].append({'bufferView': vi, 'componentType': 5122, 'count': len(raw), 'type': 'VEC4', 'normalized': True})
                ai = len(self.j['accessors']) - 1
            else:
                ai = self.acc(v, F32)
            sam.append({'input': ti, 'output': ai, 'interpolation': interp})
            ch.append({'sampler': len(sam) - 1, 'target': {'node': node, 'path': path}})
        a = {'name': name, 'samplers': sam, 'channels': ch}
        if extras:
            a['extras'] = extras
        self.j.setdefault('animations', []).append(a)

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'][0]['byteLength'] = len(self.bin)
        js = json.dumps(self.j, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        js += b' ' * (-len(js) % 4)
        total = 12 + 8 + len(js) + 8 + len(self.bin)
        with open(path, 'wb') as fh:
            fh.write(struct.pack('<III', 0x46546C67, 2, total))
            fh.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
            fh.write(struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))
        return total
