#version 300 es
// Ray-traced crystal: a convex gem given by its cutting planes. Output is premultiplied, so black is see-through.
precision highp float;
uniform vec4 uPlanes[30];   // xyz normal, w distance
uniform float uTime, uSpin, uPixel;
uniform vec4 uState;        // listening, thinking, speaking, problem (0..1, eased)
uniform float uLevel, uVoice, uNote;   // uNote: a message waits (0..1, eased)
uniform int uSamples;
in vec2 vPos;
out vec4 fragColor;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float box(vec2 p, vec2 c, vec2 s, float soft) {
    vec2 d = abs(p - c) - s;
    return smoothstep(soft, -soft, max(d.x, d.y));
}

// A dark photo studio: softboxes and coloured strip lights around the gem (world space).
vec3 studio(vec3 d) {
    float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0));
    vec2 p = vec2(az, el);
    vec3 c = mix(vec3(0.015, 0.03, 0.09), vec3(0.07, 0.12, 0.24), smoothstep(-0.8, 1.0, d.y));
    c += vec3(1.00, 0.98, 0.95) * 3.6 * box(p, vec2(-0.75, 0.62), vec2(0.30, 0.34), 0.05) * smoothstep(-1.15, -0.35, az) * (0.35 + 0.65 * smoothstep(0.3, 0.95, el));
    c += vec3(0.55, 0.90, 1.00) * 2.4 * box(p, vec2(1.25, 0.15), vec2(0.10, 0.85), 0.04);
    c += vec3(1.00, 0.45, 0.85) * 2.0 * box(p, vec2(-1.75, -0.10), vec2(0.12, 0.80), 0.05);
    c += vec3(0.45, 0.50, 1.00) * 1.8 * box(p, vec2(2.60, 0.05), vec2(0.28, 0.45), 0.10);
    c += vec3(1.00, 0.80, 0.60) * 1.5 * box(p, vec2(-2.70, 0.45), vec2(0.18, 0.22), 0.06);
    c += vec3(0.30, 0.95, 1.00) * 1.3 * box(p, vec2(0.35, -0.85), vec2(0.45, 0.12), 0.07);
    return c;
}

// Colour of the material by height: ice, aqua, rose, violet, deep blue, cyan tip.
vec3 tint(float y) {
    vec3 c = mix(vec3(0.20, 0.95, 1.00), vec3(0.20, 0.44, 1.00), smoothstep(-0.80, -0.48, y));
    c = mix(c, vec3(0.56, 0.24, 1.00), smoothstep(-0.52, -0.18, y));
    c = mix(c, vec3(1.00, 0.52, 0.78), smoothstep(-0.20, 0.10, y));
    c = mix(c, vec3(0.30, 0.86, 0.96), smoothstep(0.08, 0.34, y));
    c = mix(c, vec3(0.86, 1.00, 1.00), smoothstep(0.50, 0.82, y));
    return mix(c, vec3(1.00, 0.45, 0.16) * (0.75 + 0.4 * y), uState.w * 0.85);
}

// Nearest way out of the gem from inside. Returns distance; n is the facet normal.
float leave(vec3 o, vec3 d, out vec3 n) {
    float t = 1e3;
    n = vec3(0, 1, 0);
    for (int i = 0; i < 30; i++) {
        float s = dot(uPlanes[i].xyz, d);
        if (s > 1e-4) {
            float h = (uPlanes[i].w - dot(uPlanes[i].xyz, o)) / s;
            if (h < t) { t = h; n = uPlanes[i].xyz; }
        }
    }
    return max(t, 0.0);
}

// Light given off by the core along a stretch of ray (closed form, no marching).
float core(vec3 o, vec3 d, float len, float k) {
    vec3 q = o * vec3(1.0, 0.62, 1.0), r = d * vec3(1.0, 0.62, 1.0);
    float t = clamp(-dot(q, r) / dot(r, r), 0.0, len);
    vec3 c = q + r * t;
    return exp(-dot(c, c) * k);
}

// Follows one ray through the gem. ior differs per colour channel, which gives the fire.
vec3 inside(vec3 o, vec3 d, vec3 n, float ior, mat3 toWorld, float energy) {
    vec3 sum = vec3(0), through = vec3(1);
    d = refract(d, n, 1.0 / ior);
    for (int b = 0; b < 5; b++) {
        vec3 m;
        float len = leave(o, d, m);
        vec3 e = o + d * len, mid = o + d * len * 0.5;
        vec3 col = tint(mid.y);
        // energy core and the drifting veils it lights up
        float c = core(o, d, len, 120.0), w = core(o, d, len, 15.0);
        float veil = noise(mid * vec3(7.0, 4.5, 7.0) + vec3(0.0, -uTime * 0.28, uTime * 0.1));
        veil = smoothstep(0.42, 0.85, veil);
        vec3 hot = mix(vec3(1.0, 0.90, 0.80), col, 0.25);
        sum += through * (hot * c * (0.35 + 1.5 * energy) + col * w * (0.05 + veil * 0.42) * (0.55 + 1.3 * energy));
        through *= pow(col, vec3(len * 1.45));
        float ci = dot(d, m);
        vec3 t = refract(d, -m, ior);
        float f = 1.0;
        if (dot(t, t) > 0.0) {
            float r0 = (ior - 1.0) / (ior + 1.0);
            r0 *= r0;
            f = r0 + (1.0 - r0) * pow(max(1.0 - dot(t, m), 0.0), 5.0);
            sum += through * (1.0 - f) * studio(toWorld * t);
        }
        through *= f;
        if (max(through.x, max(through.y, through.z)) < 0.02) break;
        d = d - 2.0 * ci * m;
        o = e - m * 1e-4;
    }
    return sum + through * tint(o.y) * 0.18;
}

vec4 gem(vec2 p, mat3 toObj, mat3 toWorld, float energy) {
    vec3 ro = toObj * vec3(p * 0.93, 4.0), rd = toObj * normalize(vec3(p * 0.07, -4.0));
    float t0 = -1e3, t1 = 1e3;
    vec3 n = vec3(0, 0, 1);
    int hit = 0;
    for (int i = 0; i < 30; i++) {
        float s = dot(uPlanes[i].xyz, rd), h = (uPlanes[i].w - dot(uPlanes[i].xyz, ro)) / s;
        if (s < 0.0) { if (h > t0) { t0 = h; n = uPlanes[i].xyz; hit = i; } }
        else t1 = min(t1, h);
    }
    if (t1 <= t0) return vec4(0);
    vec3 o = ro + rd * t0;

    // polished bevels: near an edge the normal rolls over to the neighbouring facet
    float slack = 1e3;
    vec3 nb = n;
    for (int i = 0; i < 30; i++) if (i != hit) {
        float c = dot(uPlanes[i].xyz, n);
        float s = (uPlanes[i].w - dot(uPlanes[i].xyz, o)) / sqrt(max(1.0 - c * c, 1e-3));
        if (s < slack) { slack = s; nb = uPlanes[i].xyz; }
    }
    float bevel = smoothstep(0.013, 0.0, slack) * smoothstep(0.0, 0.05, t1 - t0);
    vec3 bn = normalize(n + nb * bevel * 0.95);

    float cosi = clamp(-dot(rd, bn), 0.0, 1.0);
    float fr = 0.045 + 0.955 * pow(max(1.0 - cosi, 0.0), 5.0);
    vec3 refl = studio(toWorld * reflect(rd, bn));
    vec3 st = o - n * 1e-4, c;
    c.r = inside(st, rd, n, 1.50, toWorld, energy).r;
    c.g = inside(st, rd, n, 1.535, toWorld, energy).g;
    c.b = inside(st, rd, n, 1.575, toWorld, energy).b;
    c = c * (1.0 - fr) + refl * (fr + 0.10 + bevel * 0.30);
    c += mix(tint(o.y), vec3(1), 0.55) * bevel * (0.16 + energy * 0.35);
    // light veins that run up the edges while it works
    float run = pow(0.5 + 0.5 * sin(o.y * 9.0 - uTime * 6.0), 6.0);
    c += mix(tint(o.y), vec3(1), 0.4) * bevel * run * (uState.y * 1.3 + uState.x * uLevel);
    return vec4(c, 1);
}

vec3 film(vec3 x) { x *= 0.92; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

float ringLine(float d, float w) { return smoothstep(w + uPixel * 1.5, w, abs(d)) + 0.32 * exp(-abs(d) * 46.0); }

void main() {
    float bob = sin(uTime * 1.1) * 0.022;
    vec2 p = vPos - vec2(0, bob);
    float energy = clamp(0.20 + 0.07 * sin(uTime * 1.3) + uState.x * (0.24 + 0.65 * uLevel) + uState.y * (0.32 + 0.16 * sin(uTime * 4.2))
            + uState.z * (0.18 + 0.72 * uVoice), 0.0, 1.2);
    float tx = 0.17 + 0.05 * sin(uTime * 0.53), tz = 0.05 * sin(uTime * 0.41);
    float cy = cos(uSpin), sy = sin(uSpin), cx = cos(tx), sx = sin(tx), cz = cos(tz), sz = sin(tz);
    mat3 toWorld = mat3(cz, sz, 0, -sz, cz, 0, 0, 0, 1) * mat3(1, 0, 0, 0, cx, sx, 0, -sx, cx) * mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy);
    mat3 toObj = transpose(toWorld);

    vec4 g = vec4(0);
    if (abs(p.x) < 0.56 && abs(p.y) < 0.92) {
        for (int i = 0; i < uSamples; i++) {
            vec2 j = uSamples == 1 ? vec2(0) : i == 0 ? vec2(-0.125, -0.375) : i == 1 ? vec2(0.375, -0.125)
                    : i == 2 ? vec2(-0.375, 0.125) : vec2(0.125, 0.375);
            vec4 s = gem(p + j * uPixel, toObj, toWorld, energy);
            g += vec4(film(s.rgb), s.a);
        }
        g /= float(uSamples);
    }

    // light spilling into the air around it
    float r = length(p * vec2(1.0, 0.62)), R = length(p);
    float edge = smoothstep(1.0, 0.72, max(R, max(abs(vPos.x), abs(vPos.y))));
    vec3 aura = mix(vec3(0.38, 0.36, 1.0), vec3(0.25, 0.85, 1.0), clamp(p.y * 0.8 + 0.5 + uState.x * 0.5, 0.0, 1.0));
    aura = mix(aura, vec3(1.0, 0.42, 0.15), uState.w);
    vec3 air = aura * exp(-r * r * 9.0) * (0.24 + energy * 0.75);

    // listening: a bright ring that breathes in silence and moves with the voice, and light drawn inwards, so it can't be mistaken for rest
    float a = atan(p.y, p.x), breath = 0.72 + 0.28 * sin(uTime * 2.6);
    float wave = (sin(a * 9.0 + uTime * 5.0) * 0.5 + sin(a * 14.0 - uTime * 7.0) * 0.3 + sin(a * 5.0 + uTime * 3.0) * 0.4) * uLevel * 0.06;
    vec3 holo = mix(vec3(0.25, 1.0, 0.70), vec3(0.40, 0.92, 1.0), 0.5 + 0.5 * sin(a + uTime * 0.8));
    float off = abs(R - 0.78 - wave);
    air += holo * uState.x * (ringLine(off, 0.013) * 1.5 + 0.55 * exp(-off * 11.0) * breath);
    for (int i = 0; i < 2; i++) {
        float go = fract(uTime * 0.55 + float(i) * 0.5), in_ = (R - 1.0 + go * 0.52) * 20.0;
        air += holo * uState.x * exp(-in_ * in_) * sin(go * 3.14159) * (0.30 + 0.9 * uLevel);
    }

    // thinking: two comets on tilted orbits, passing behind and in front
    for (int i = 0; i < 2; i++) {
        float s = i == 0 ? 1.0 : -1.0, k = s * 0.42, ck = cos(k), sk = sin(k);
        vec2 q = mat2(ck, -sk, sk, ck) * p;
        vec2 e = vec2(q.x, q.y / 0.26);
        float d = (length(e) - 0.80) * 0.26 * length(e) / max(length(vec2(e.x * 0.26, e.y)), 1e-3);
        float ang = atan(e.y, e.x), tail = fract((ang * -s + uTime * 3.4) / 6.2831853 + float(i) * 0.5);
        float lit = pow(1.0 - tail, 3.5) * smoothstep(0.0, 0.03, tail) + 0.05;
        float vis = q.y > 0.0 ? 1.0 - g.a : 1.0;
        air += mix(vec3(0.55, 0.95, 1.0), vec3(0.95, 0.75, 1.0), float(i)) * ringLine(d, 0.004 + 0.005 * pow(1.0 - tail, 12.0)) * lit * vis * uState.y * 1.3;
        if (vis == 1.0 && g.a > 0.0) g.rgb += vec3(0.7, 0.9, 1.0) * ringLine(d, 0.004) * lit * uState.y * g.a;
    }

    // a message waits: one slow spark circles the gem, behind it and in front, and beats softly
    if (uNote > 0.001) {
        float k = -0.30, ck = cos(k), sk = sin(k), h = uTime * 0.85, beat = 0.72 + 0.28 * sin(uTime * 2.4);
        vec2 q = mat2(ck, -sk, sk, ck) * p, e = vec2(q.x, q.y / 0.26);
        float d = (length(e) - 0.80) * 0.26 * length(e) / max(length(vec2(e.x * 0.26, e.y)), 1e-3);
        float tail = fract((h - atan(e.y, e.x)) / 6.2831853), lit = pow(1.0 - tail, 7.0) * smoothstep(0.0, 0.02, tail);
        vec2 at = q - vec2(cos(h), sin(h) * 0.26) * 0.80;
        float spark = exp(-dot(at, at) * 520.0) * 1.6 + exp(-dot(at, at) * 70.0) * 0.30;
        float vis = sin(h) > 0.0 ? 1.0 - g.a : 1.0;
        vec3 c = vec3(0.56, 0.95, 0.96) * (ringLine(d, 0.004) * lit * 0.8 + spark * beat) * uNote;
        air += c * vis;
        if (vis == 1.0 && g.a > 0.0) g.rgb += c * g.a;
    }

    // speaking: soft waves leaving the gem
    float w = fract(uTime * 0.9);
    float ripple = (R - 0.45 - w * 0.5) * 16.0; // pow of a negative number is undefined, and blank on some chips
    air += aura * uState.z * exp(-ripple * ripple) * (1.0 - w) * 0.45 * (0.4 + uVoice);

    air *= edge;
    vec3 col = min(g.rgb, vec3(1)) + air * (1.0 - g.a * 0.72);
    float alpha = clamp(g.a * 0.94 + max(air.r, max(air.g, air.b)) * 0.62 * (1.0 - g.a), 0.0, 1.0);
    col += (hash(vec3(gl_FragCoord.xy, fract(uTime))) - 0.5) / 255.0 * step(0.004, alpha);
    fragColor = vec4(clamp(col, 0.0, 1.0), alpha);
}
