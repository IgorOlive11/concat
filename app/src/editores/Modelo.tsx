// Modelo 3D com o three.js. Desenha so quando a pessoa mexe ou o modelo tem animacao propria.
import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import {
  AmbientLight,
  AnimationMixer,
  Box3,
  Clock,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cores } from './midia';

export default function Modelo(p: { url: string; nome: string }) {
  let caixa!: HTMLDivElement;
  const [erro, poeErro] = createSignal('');
  onMount(() => {
    const desenha = new WebGLRenderer({ antialias: true, alpha: true }),
      cena = new Scene(),
      camera = new PerspectiveCamera(40, 1, 0.01, 1000),
      gira = new OrbitControls(camera, desenha.domElement);
    caixa.append(desenha.domElement);
    cena.add(new AmbientLight(0xffffff, 1.6));
    const sol = new DirectionalLight(0xffffff, 2.4);
    sol.position.set(3, 5, 4);
    cena.add(sol);
    let mistura: AnimationMixer | undefined,
      quadro = 0,
      vivo = true;
    const relogio = new Clock();
    const pinta = () => {
      quadro = 0;
      if (!vivo) return;
      mistura?.update(relogio.getDelta());
      desenha.render(cena, camera);
      if (mistura && !document.hidden) quadro = requestAnimationFrame(pinta);
    };
    const pede = () => {
      quadro ||= requestAnimationFrame(pinta);
    };
    gira.addEventListener('change', pede);
    const mede = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = caixa;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      desenha.setPixelRatio(Math.min(2, devicePixelRatio));
      desenha.setSize(w, h);
      pede();
    });
    mede.observe(caixa);
    const poe = (o: Object3D) => {
      const b = new Box3().setFromObject(o),
        c = b.getCenter(new Vector3()),
        t = b.getSize(new Vector3()).length() || 1;
      o.position.sub(c);
      cena.add(o);
      camera.position.set(t * 0.7, t * 0.45, t * 1.1);
      camera.near = t / 200;
      camera.far = t * 20;
      camera.updateProjectionMatrix();
      gira.update();
      pede();
    };
    const materia = () => new MeshStandardMaterial({ color: cores().destaque, roughness: 0.6 });
    const fim = p.nome.split('.').at(-1)!.toLowerCase();
    void (async () => {
      const b = await (await fetch(p.url)).arrayBuffer();
      if (fim === 'stl') {
        const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
        poe(new Mesh(new STLLoader().parse(b), materia()));
      } else if (fim === 'obj') {
        const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
        poe(new OBJLoader().parse(new TextDecoder().decode(b)));
      } else {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
        const g = await new GLTFLoader().parseAsync(b, p.url.replace(/[^/]*$/, ''));
        if (g.animations.length) {
          mistura = new AnimationMixer(g.scene);
          mistura.clipAction(g.animations[0]).play();
        }
        poe(g.scene);
      }
    })().catch(() => poeErro('Não consegui abrir este modelo'));
    onCleanup(() => {
      vivo = false;
      cancelAnimationFrame(quadro);
      mede.disconnect();
      gira.dispose();
      desenha.dispose();
    });
  });
  return (
    <div class="ver-modelo" ref={caixa} role="img" aria-label={p.nome}>
      <Show when={erro()}>
        <div class="espera">{erro()}</div>
      </Show>
    </div>
  );
}
