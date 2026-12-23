import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFightStore } from '../stores/fightStore';
import { Robot3DModel } from '../lib/robot3DModel';
import { CombatVFX3D } from '../lib/combatVFX3D';

/** Straight wooden boards, drawn once into a texture. */
function boards(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 16; y++) {
    const offset = (y * 397) % 1024;
    for (let k = -1; k < 2; k++) {
      g.fillStyle = `hsl(${23 + ((y * 7 + k * 5) % 6)} 46% ${33 + ((y * 11 + k * 17) % 9)}%)`;
      g.fillRect(offset + k * 1024, y * 64, 1022, 62);
    }
    g.fillStyle = 'rgba(40,18,6,.16)';
    for (let i = 0; i < 9; i++) g.fillRect((offset + i * 131) % 1024, y * 64 + 6 + ((i * 23) % 50), 90 + ((i * 37) % 160), 1.5);
  }
  // The fighting square.
  g.strokeStyle = 'rgba(255,240,214,.9)';
  g.lineWidth = 7;
  g.strokeRect(212, 330, 600, 364);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Paper screens with a red sun, lit from behind. */
function screens(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 640;
  const g = c.getContext('2d')!;
  const glow = g.createRadialGradient(1024, 330, 60, 1024, 330, 1100);
  glow.addColorStop(0, '#fff1cf');
  glow.addColorStop(0.55, '#edcf9d');
  glow.addColorStop(1, '#a9805a');
  g.fillStyle = glow;
  g.fillRect(0, 0, 2048, 640);
  g.fillStyle = '#d8432f';
  g.beginPath();
  g.arc(1024, 330, 205, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#3a2016';
  for (let x = 0; x <= 2048; x += 64) g.fillRect(x - (x % 256 ? 2 : 9), 0, x % 256 ? 4 : 18, 640);
  for (let y = 0; y <= 640; y += 80) g.fillRect(0, y - 2, 2048, 4);
  g.fillRect(0, 0, 2048, 26);
  g.fillRect(0, 520, 2048, 120);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Arena3DCanvas() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [slow, setSlow] = useState(false);
  const setView3D = useFightStore((s) => s.setView3D);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setView3D(false); // no 3D here, so show the flat view
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 400;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#2a1812');
    scene.fog = new THREE.Fog('#2a1812', 24, 46);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 6.2, 17.8);
    camera.lookAt(0, 1.9, 0);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    container.appendChild(renderer.domElement);

    const sharedGeoms: THREE.BufferGeometry[] = [];
    const sharedMats: THREE.Material[] = [];

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setView3D(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    // Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#ffe9cc', '#4a2c1d', 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff3dc', 2.1);
    keyLight.position.set(6, 12, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -2;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#ffb27a', 1.2);
    rimLight.position.set(-8, 6, -6);
    scene.add(rimLight);

    const spotLight = new THREE.SpotLight('#ffe3b0', 1.5, 25, Math.PI / 4, 0.4);
    spotLight.position.set(0, 10, 0);
    spotLight.target.position.set(0, 0, 0);
    scene.add(spotLight);
    scene.add(spotLight.target);

    const textures = [boards(), screens()];
    const add = (geom: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      sharedGeoms.push(geom);
      sharedMats.push(mat);
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      return mesh;
    };
    const floor = add(new THREE.PlaneGeometry(36, 24), new THREE.MeshStandardMaterial({ map: textures[0], roughness: 0.55, metalness: 0.05 }), 0, 0, 1);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    add(new THREE.PlaneGeometry(40, 12.5), new THREE.MeshBasicMaterial({ map: textures[1] }), 0, 5.4, -9);
    const wood = new THREE.MeshStandardMaterial({ color: '#4a2618', roughness: 0.7 });
    for (const x of [-13, 13]) add(new THREE.BoxGeometry(0.9, 13, 0.9), wood, x, 6, -8.2).castShadow = true;
    add(new THREE.BoxGeometry(40, 0.8, 1), wood, 0, 9.7, -8.2);
    // Paper lanterns in the fighters' colours.
    for (const [x, color] of [[-9.4, '#ff6a55'], [9.4, '#5b93ff']] as const) {
      const lantern = add(new THREE.SphereGeometry(0.85, 20, 14), new THREE.MeshBasicMaterial({ color }), x, 7.4, -6.6);
      lantern.scale.y = 1.25;
      const lamp = new THREE.PointLight(color, 26, 16);
      lamp.position.set(x, 6.8, -5.6);
      scene.add(lamp);
    }

    // Sleek Titanium White & Crimson/Cobalt Articulated 3D Mecha Models
    const redRobot = new Robot3DModel({
      primaryColor: '#f8fafc',
      accentColor: '#ef4444',
      emissiveColor: '#ff3333',
    });
    scene.add(redRobot.group);

    const blueRobot = new Robot3DModel({
      primaryColor: '#f1f5f9',
      accentColor: '#2563eb',
      emissiveColor: '#38bdf8',
    });
    scene.add(blueRobot.group);

    const combatVFX = new CombatVFX3D(scene, camera);

    let lastSeenHitId = useFightStore.getState().lastHitEvent?.id ?? 0;
    let lastFpsUpdate = performance.now();

    let animId: number;
    let lastTime = performance.now();
    const frameTimes: number[] = [];
    let slowSeconds = 0;

    const renderLoop = () => {
      const now = performance.now();
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      frameTimes.push(now);
      if (frameTimes.length > 40) frameTimes.shift();
      if (now - lastFpsUpdate > 1000 && frameTimes.length === 40) {
        lastFpsUpdate = now;
        const fps = (39 * 1000) / (now - frameTimes[0]);
        slowSeconds = fps < 24 ? slowSeconds + 1 : 0;
        if (slowSeconds === 2) renderer.setPixelRatio(1); // first try drawing fewer pixels
        if (slowSeconds === 6) setSlow(true);
      }

      const state = useFightStore.getState();
      const { red: currentRed, blue: currentBlue } = state;

      redRobot.setAccent(state.redWho === 'mine' ? state.me.color : state.redWho === 'guest' ? state.guest?.color ?? '#ef4444' : '#ef4444');
      blueRobot.setAccent(state.blueWho === 'mine' ? state.me.color : state.blueWho === 'guest' ? state.guest?.color ?? '#2563eb' : '#2563eb');
      redRobot.updatePose(currentRed, currentBlue, delta);
      blueRobot.updatePose(currentBlue, currentRed, delta);

      const redPos = redRobot.group.position;
      const bluePos = blueRobot.group.position;
      const midX = (redPos.x + bluePos.x) / 2;
      const midZ = (redPos.z + bluePos.z) / 2;
      const dist = Math.abs(redPos.x - bluePos.x);

      // Close enough to feel the hits, far enough to keep both fighters in frame on any screen shape.
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const targetCamZ = Math.max(9.5, (dist / 2 + 2.6) / (half * camera.aspect) + 1.5);
      const targetCamX = midX * 0.85;
      const targetCamY = 3.1 + targetCamZ * 0.09;

      const baseCamPos = combatVFX.baseCameraPos;
      baseCamPos.x = THREE.MathUtils.damp(baseCamPos.x, targetCamX, 6, delta);
      baseCamPos.y = THREE.MathUtils.damp(baseCamPos.y, targetCamY, 6, delta);
      baseCamPos.z = THREE.MathUtils.damp(baseCamPos.z, targetCamZ, 6, delta);

      camera.lookAt(midX * 0.95, 2.75, midZ * 0.5);

      combatVFX.update(delta);

      const hit = state.lastHitEvent;
      if (hit && hit.id !== lastSeenHitId) {
        lastSeenHitId = hit.id;
        const hitX3D = (redPos.x + bluePos.x) / 2;
        const hitY3D = hit.attackType === 'kick' ? 1.85 : 2.5;
        const hitZ3D = (redPos.z + bluePos.z) / 2;
        const attackerFacing = hit.attacker === 'red' ? currentRed.facing : currentBlue.facing;

        combatVFX.triggerImpact(hitX3D, hitY3D, hitZ3D, {
          isCrit: hit.isCrit,
          isBlocked: hit.isBlocked,
          attackType: hit.attackType,
          attackerFacing,
          speed: state.speed,
        });
      }

      renderer.render(scene, camera);
      animId = requestAnimationFrame(renderLoop);
    };

    animId = requestAnimationFrame(renderLoop);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      combatVFX.dispose();
      redRobot.dispose();
      blueRobot.dispose();
      sharedGeoms.forEach((g) => g.dispose());
      sharedMats.forEach((m) => m.dispose());
      textures.forEach((x) => x.dispose());
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [setView3D]);

  return (
    <div className="relative h-full w-full select-none">
      <div ref={mountRef} className="h-full w-full" role="img" aria-label="Two robots fighting in a dojo" />
      {slow && (
        <p className="absolute inset-x-0 bottom-3 mx-auto w-fit rounded-lg bg-hall/90 px-4 py-2 text-sm text-ink">
          3D is running slowly here.{' '}
          <button className="font-bold underline" onClick={() => setView3D(false)}>Use the flat view</button>
        </p>
      )}
    </div>
  );
}
