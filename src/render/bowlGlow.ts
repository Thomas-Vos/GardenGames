import * as THREE from 'three';

/** Zo ver veert een bordje omhoog. */
const LIFT = 0.045;
/** Hoe stijf de veer is en hoe snel hij uitdempt: één keer doorschieten en dan stil. */
const [STIFFNESS, DAMPING] = [190, 13];
const LIGHT = 0.55;

interface Bowl {
  /** Het bordje met zijn tekst en schroeven. De palen blijven staan. */
  board: { part: THREE.Object3D; y: number }[];
  materials: THREE.MeshStandardMaterial[];
  near: number;
  height: number;
  speed: number;
}

/** Bij de voerbak waar je staat licht de bak op en veert het bordje omhoog. Alleen beeld, en alleen voor jezelf. */
export class BowlGlow {
  private readonly bowls = new Map<string, Bowl>();

  /** Voor de bak en voor zijn bordje: bij allebei is het eerste deel het gekleurde. */
  add(id: string, thing: THREE.Group): void {
    const bowl = this.bowl(id);
    const colored = thing.children[0] as THREE.Mesh;
    // Bakken met dezelfde kleur delen een materiaal, en er mag er maar één oplichten.
    const material = (colored.material as THREE.MeshStandardMaterial).clone();
    material.emissive.copy(material.color);
    material.emissiveIntensity = 0;
    colored.material = material;
    bowl.materials.push(material);
    if (thing.name !== 'voerbak') bowl.board.push({ part: colored, y: colored.position.y });
  }

  addText(id: string, text: THREE.Object3D): void {
    this.bowl(id).board.push({ part: text, y: text.position.y });
  }

  /** `calm` is voor wie liever weinig beweging ziet: dan licht de bak alleen op. */
  update(near: string | null, dt: number, calm: boolean): void {
    for (const [id, bowl] of this.bowls) {
      const wanted = Number(id === near);
      if (bowl.near === wanted && bowl.height === wanted && bowl.speed === 0) continue;
      bowl.near += (wanted - bowl.near) * Math.min(1, dt * 12);
      if (Math.abs(wanted - bowl.near) < 0.01) bowl.near = wanted;
      // In kleine stapjes, anders slaat de veer op hol als het beeld hapert.
      const steps = Math.ceil(dt / 0.01);
      for (let i = 0; i < steps; i++) {
        bowl.speed += ((wanted - bowl.height) * STIFFNESS - bowl.speed * DAMPING) * (dt / steps);
        bowl.height += bowl.speed * (dt / steps);
      }
      if (Math.abs(wanted - bowl.height) < 0.002 && Math.abs(bowl.speed) < 0.02) [bowl.height, bowl.speed] = [wanted, 0];
      for (const material of bowl.materials) material.emissiveIntensity = bowl.near * LIGHT;
      for (const { part, y } of bowl.board) part.position.y = y + (calm ? 0 : bowl.height * LIFT * part.scale.y);
    }
  }

  private bowl(id: string): Bowl {
    let bowl = this.bowls.get(id);
    if (!bowl) this.bowls.set(id, (bowl = { board: [], materials: [], near: 0, height: 0, speed: 0 }));
    return bowl;
  }
}
