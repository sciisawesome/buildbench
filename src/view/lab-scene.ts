import * as THREE from 'three';
import { PALETTE } from './palette';
import { makeEngineer, makePotato } from './stunt-scene';

export class LabScene {
  readonly root = new THREE.Group();
  readonly rollers = new THREE.Group();
  readonly nozzle = new THREE.Group();
  readonly ballast = new THREE.Group();
  readonly sawdust = new THREE.Group();
  readonly engineer = makeEngineer();
  visible = false;
  private rollerSpin = 0;

  constructor() {
    this.root.name = 'destruction-lab';
    this.root.add(this.rollers, this.nozzle, this.ballast, this.sawdust, this.engineer);
    this.buildRollers();
    this.buildNozzle();
    this.engineer.position.set(-6, 22, 0);
    this.engineer.scale.setScalar(0.9);
    this.root.visible = false;
  }

  setVisible(on: boolean): void {
    this.visible = on;
    this.root.visible = on;
  }

  setBallast(count: number): void {
    this.clear(this.ballast);
    const n = Math.max(1, Math.min(30, Math.round(count)));
    for (let i = 0; i < n; i += 1) {
      const potato = makePotato(0, 0, 0, false);
      const layer = Math.floor(i / 6);
      const slot = i % 6;
      potato.position.set(-8 + (slot % 3) * 7, 14 + layer * 7, -8 + Math.floor(slot / 3) * 8);
      potato.scale.setScalar(0.72);
      this.ballast.add(potato);
    }
  }

  ejectPotato(index: number, wind: number): void {
    const potato = this.ballast.children[index];
    if (!potato) return;
    potato.position.x -= 8 + wind * 18;
    potato.position.y += 2;
  }

  step(dt: number, rpm: number, wind: number): void {
    this.rollerSpin += (rpm / 12000) * dt * 28;
    for (const child of this.rollers.children) child.rotation.z = this.rollerSpin;
    this.nozzle.position.x = -78 + Math.min(1, wind + 0.15) * 10;
    if (rpm > 2000 && Math.random() < 0.18) this.puff();
    for (let i = this.sawdust.children.length - 1; i >= 0; i -= 1) {
      const bit = this.sawdust.children[i];
      if (!bit) continue;
      bit.position.y += dt * 8;
      bit.position.x += dt * 6;
      const age = Number(bit.userData.age ?? 0) + dt;
      bit.userData.age = age;
      if (age > 0.7) {
        this.sawdust.remove(bit);
      }
    }
  }

  leftoverCount(): number {
    return this.sawdust.children.length;
  }

  reset(): void {
    this.clear(this.sawdust);
    this.setBallast(1);
  }

  private puff(): void {
    const bit = new THREE.Mesh(
      new THREE.SphereGeometry(0.7, 6, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.birch, roughness: 0.9, metalness: 0 }),
    );
    bit.position.set(-20 + Math.random() * 8, 8, (Math.random() - 0.5) * 16);
    bit.userData.age = 0;
    this.sawdust.add(bit);
  }

  private buildRollers(): void {
    const brass = new THREE.MeshStandardMaterial({
      color: PALETTE.brassSatin,
      metalness: 0.65,
      roughness: 0.35,
    });
    for (const z of [-16, 16]) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 18, 24), brass);
      drum.rotation.x = Math.PI / 2;
      drum.position.set(-45, 7, z);
      drum.castShadow = true;
      this.rollers.add(drum);
    }
  }

  private buildNozzle(): void {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(10, 16, 36, 20),
      new THREE.MeshStandardMaterial({ color: PALETTE.tableShade, roughness: 0.4, metalness: 0.2 }),
    );
    body.rotation.z = Math.PI / 2;
    this.nozzle.add(body);
    this.nozzle.position.set(-86, 22, 0);
  }

  private clear(group: THREE.Group): void {
    while (group.children.length) {
      const child = group.children[0];
      if (!child) break;
      group.remove(child);
    }
  }
}
