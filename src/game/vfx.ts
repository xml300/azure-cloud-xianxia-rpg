import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
}

interface RingBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

const MAX_PARTICLES = 360;

export class VfxSystem {
  public shakeIntensity = 0;

  private scene: THREE.Scene;
  private particles: Particle[] = [];
  private instMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private rings: RingBurst[] = [];
  private ringGeo = new THREE.RingGeometry(0.65, 1.0, 24);
  private nextSlot = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const geo = new THREE.OctahedronGeometry(0.18, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.instMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.instMesh.frustumCulled = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color(0xffffff),
        life: 0,
        maxLife: 1,
        scale: 1,
        gravity: 0,
      });
      this.instMesh.setMatrixAt(i, zeroMatrix);
      this.instMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.instMesh.instanceMatrix.needsUpdate = true;
    if (this.instMesh.instanceColor) this.instMesh.instanceColor.needsUpdate = true;
    scene.add(this.instMesh);
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.85, Math.max(this.shakeIntensity, amount));
  }

  public spawnBurst(
    origin: THREE.Vector3,
    colorHex: number,
    count = 14,
    speed = 7.5,
    scale = 1.0,
    gravity = -8
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.nextSlot];
      this.nextSlot = (this.nextSlot + 1) % MAX_PARTICLES;

      p.active = true;
      p.pos.copy(origin);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.45 + Math.random() * 0.75);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * s,
        Math.abs(Math.cos(phi)) * s * 0.85 + 1.5,
        Math.sin(phi) * Math.sin(theta) * s
      );
      p.color.setHex(colorHex);
      p.maxLife = 0.35 + Math.random() * 0.38;
      p.life = p.maxLife;
      p.scale = scale * (0.65 + Math.random() * 0.7);
      p.gravity = gravity;
    }
  }

  public spawnTrailSpark(origin: THREE.Vector3, vel: THREE.Vector3, colorHex: number, scale = 0.85): void {
    const p = this.particles[this.nextSlot];
    this.nextSlot = (this.nextSlot + 1) % MAX_PARTICLES;

    p.active = true;
    p.pos.set(
      origin.x + (Math.random() - 0.5) * 0.45,
      origin.y + (Math.random() - 0.5) * 0.35,
      origin.z + (Math.random() - 0.5) * 0.45
    );
    p.vel.copy(vel).multiplyScalar(-0.18);
    p.vel.y += (Math.random() - 0.5) * 1.4;
    p.color.setHex(colorHex);
    p.maxLife = 0.32 + Math.random() * 0.25;
    p.life = p.maxLife;
    p.scale = scale;
    p.gravity = 0;
  }

  public spawnInwardQi(center: THREE.Vector3, colorHex: number): void {
    const p = this.particles[this.nextSlot];
    this.nextSlot = (this.nextSlot + 1) % MAX_PARTICLES;

    const ang = Math.random() * Math.PI * 2;
    const rad = 3.2 + Math.random() * 2.4;
    p.active = true;
    p.pos.set(center.x + Math.cos(ang) * rad, center.y + 0.3 + Math.random() * 1.6, center.z + Math.sin(ang) * rad);
    p.vel.set(-Math.cos(ang) * 4.5, 0.8, -Math.sin(ang) * 4.5);
    p.color.setHex(colorHex);
    p.maxLife = 0.65;
    p.life = 0.65;
    p.scale = 0.72;
    p.gravity = 0;
  }

  public spawnShockRing(
    pos: THREE.Vector3,
    colorHex: number,
    startScale = 0.6,
    endScale = 6.0,
    duration = 0.38,
    lookDir?: THREE.Vector3
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(pos);
    if (lookDir) {
      mesh.lookAt(pos.clone().add(lookDir));
    } else {
      mesh.rotation.x = -Math.PI / 2;
    }
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.rings.push({ mesh, mat, life: duration, maxLife: duration, startScale, endScale });
  }

  public update(dt: number): void {
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.8);
    }

    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.instMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.life * 6, p.life * 8, 0);
      this.dummy.scale.setScalar(p.scale * t);
      this.dummy.updateMatrix();
      this.instMesh.setMatrixAt(i, this.dummy.matrix);
      this.instMesh.setColorAt(i, p.color);
    }

    if (dirty) {
      this.instMesh.instanceMatrix.needsUpdate = true;
      if (this.instMesh.instanceColor) this.instMesh.instanceColor.needsUpdate = true;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const s = THREE.MathUtils.lerp(r.startScale, r.endScale, t);
      r.mesh.scale.setScalar(s);
      r.mat.opacity = 0.85 * (1 - t);
    }
  }
}
