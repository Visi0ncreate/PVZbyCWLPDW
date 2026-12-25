// v75: powietrze. Jedna funkcja koloru oddali dla mgły i nieba na horyzoncie, więc dalekie góry i miasta wtapiają się w niebo:
// w stronę słońca mgła jest złota, z dala od niego lekko błękitna, a nisko przy ziemi trochę gęstsza niż na szczytach.
// Mgłę wszystkich materiałów podmienia się raz, w kawałkach shaderów three.js – import tego pliku wystarcza.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(0.64, 0.54, 0.49).normalize();
const v3 = (v) => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;
// d – kierunek patrzenia (świat), base – kolor mgły (liniowy). W deszczu mgła jest ciemna i szara, więc słońce jej nie złoci.
export const AIR_GLSL = `
vec3 airLight(vec3 d, vec3 base) {
  float s = max(dot(d, ${v3(SUN_DIR)}), 0.0), dry = smoothstep(0.38, 0.60, base.g);
  vec3 gold = vec3(1.02, 0.80, 0.56);
  return mix(base, gold, dry * (0.34 * s * s + 0.32 * pow(s, 8.0)));
}`;
const C = THREE.ShaderChunk;
C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogW;');
C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z; vFogW = mvPosition.xyz * mat3( viewMatrix );');
C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', `varying float vFogDepth; varying vec3 vFogW;${AIR_GLSL}`);
C.fog_fragment = `
#ifdef USE_FOG
  float fogD = length( vFogW ), fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  float fogLow = exp( - max( vFogW.y + cameraPosition.y - 6.0, 0.0 ) / 55.0 );
  fogFactor = max( fogFactor, ( 1.0 - exp( - fogD / fogFar * 0.36 ) ) * ( 0.30 + 0.34 * fogLow ) );
  #ifdef TONE_MAPPING
    // obraz idzie prosto na ekran (Niska): kolor mgły jest już w sRGB
    vec3 fogAir = sRGBTransferOETF( vec4( toneMapping( airLight( vFogW / max( fogD, 0.001 ), sRGBTransferEOTF( vec4( fogColor, 1.0 ) ).rgb ) ), 1.0 ) ).rgb;
  #else
    vec3 fogAir = airLight( vFogW / max( fogD, 0.001 ), fogColor );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogAir, fogFactor );
#endif
`;
