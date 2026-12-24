"""Renders the phone's own shader on a desktop (Mesa): python3 test/render_crystal.py out.png"""
import math, re, sys, time, moderngl, numpy as np
from PIL import Image, ImageDraw
root = __file__.rsplit('/', 2)[0] + '/app/src/main/'
src = open(root + 'res/raw/crystal.glsl').read()

def planes():
    out = []
    def add(az, el, d): az, el = math.radians(az), math.radians(el); out.append((math.cos(el)*math.cos(az), math.sin(el), math.cos(el)*math.sin(az), d))
    java = open(root + 'java/dev/ofir/companion/Gem.java').read()
    for m in re.finditer(r'\{(-?[\d.]+)f?, (-?[\d.]+)f?, (-?[\d.]+)f?\}', java): add(*map(float, m.groups()))
    return np.array(out, 'f4')

ctx = moderngl.create_standalone_context(backend='egl')
print(ctx.info['GL_RENDERER'], ctx.version_code)
VS = '#version 300 es\nin vec2 a; out vec2 vPos; void main(){ vPos = a; gl_Position = vec4(a, 0.0, 1.0); }'
prog = ctx.program(vertex_shader=VS, fragment_shader=src)
P = planes(); assert len(P) == 30, len(P)
prog['uPlanes'].write(P.tobytes())
vao = ctx.vertex_array(prog, [(ctx.buffer(np.array([-1,-1,1,-1,-1,1,1,1], 'f4').tobytes()), '2f', 'a')])

def frame(size, t, spin, state=(0,0,0,0), level=0, voice=0, bg=(0,0,0), n=4):
    f = ctx.framebuffer([ctx.texture((size, size), 4)]); f.use(); f.clear()
    for k, v in dict(uTime=t, uSpin=spin, uPixel=2/size, uState=state, uLevel=level, uVoice=voice, uSamples=n).items(): prog[k] = v
    vao.render(moderngl.TRIANGLE_STRIP)
    im = np.frombuffer(f.read(components=4), 'u1').reshape(size, size, 4)[::-1].astype('f4')
    return Image.fromarray(np.clip(im[..., :3] + np.array(bg) * (1 - im[..., 3:]/255), 0, 255).astype('u1'))

if __name__ == '__main__':
    states = [('Idle',(0,0,0,0),0,0),('Listening',(1,0,0,0),.6,0),('Thinking',(0,1,0,0),0,0),('Speaking',(0,0,1,0),0,.8),('Problem',(0,0,0,1),0,0)]
    W = Image.new('RGB', (1900, 1000)); d = ImageDraw.Draw(W); t0 = time.time()
    for i, (name, s, l, v) in enumerate(states):
        W.paste(frame(380, 1.3+i*.7, .3+i*.5, s, l, v), (i*380, 0))
        W.paste(frame(380, 5+i*.6, 1.2+i*.37, s, l*.4, v*.4), (i*380, 400))
        W.paste(frame(190, 3+i, i, s, l, v, (236,232,224)), (i*380+95, 795))
        d.text((i*380+165, 382), name, fill='white')
    ic = Image.new('RGBA', (192,192)); ImageDraw.Draw(ic).rounded_rectangle((0,0,191,191), 42, fill=(6,8,18,255)); ic.paste(frame(184, 1.3, .9, (0,0,0,0), 0, 0, (6,8,18)), (4,4)); ic.save(root + 'res/mipmap-xxxhdpi/icon.png')
    print('render seconds', round(time.time()-t0, 1)); W.save(sys.argv[1])
