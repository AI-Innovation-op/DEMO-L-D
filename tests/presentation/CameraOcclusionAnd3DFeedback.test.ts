import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraOcclusionResolver3D } from '../../src/presentation/three/CameraOcclusionResolver3D';
import { ThreeVisualDesignSystem } from '../../src/presentation/three/ThreeVisualDesignSystem';
import {
  resolveActiveCampaignObjective,
  CampaignWorldSnapshot3D
} from '../../src/domain/story/CampaignSequence3D';

function makeSnapshot(overrides: Partial<CampaignWorldSnapshot3D> = {}): CampaignWorldSnapshot3D {
  return {
    currentArea: 'surface',
    narrativePhase: 'DAWN_CALM',
    hasAidedVillagersOrCedric: false,
    hasDeliveredBirdOnOakHill: false,
    hasTalkedToKhaterineOrFought: false,
    hasVisitedApothecary: false,
    morwennaAwakened: false,
    morwennaDefeated: false,
    cemeteryGateOpen: false,
    inquisitorDefeated: false,
    rootProwlerDefeated: false,
    hasWillowFang: false,
    hasInspectedBurnedBarn: false,
    hasCollectedWillowBird: false,
    crucibleGuardianDefeated: false,
    hasFreedRefugees: false,
    captainVaneAwakened: false,
    captainVaneDefeated: false,
    destroyedNarcoticBraziersCount: 0,
    shatteredGuiltMirrors: 0,
    hasClearedMirrorGallery: false,
    rexMalphasAwakened: false,
    rexMalphasDefeated: false,
    hasForgedAlbaGris: false,
    astarothDefeated: false,
    ...overrides
  };
}

describe('3D Playtest Feedback Upgrades (Camera Occlusion, Diegetic Guidance & HD-2D Coherence)', () => {
  it('pulls 3rd-person camera smoothly in front of solid structural walls instead of clipping behind them', () => {
    const resolver = new CameraOcclusionResolver3D();
    const scene = new THREE.Scene();
    const heroGroup = new THREE.Group();
    heroGroup.position.set(0, 0, 0);
    scene.add(heroGroup);

    // Thick church facade wall between hero (z = 0) and desired camera (z = 4.0) at z = 2.2
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x221a33 });
    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(8.0, 5.0, 0.6), wallMat);
    wallMesh.position.set(0, 2.5, 2.2);
    wallMesh.updateMatrixWorld(true);
    scene.add(wallMesh);

    const desiredCam = new THREE.Vector3(0, 2.3, 4.0);
    const resolved = resolver.resolve(scene, heroGroup, desiredCam, 0.05, true);

    expect(resolved.z).toBeLessThan(2.0);
    expect(resolved.y).toBeGreaterThan(1.5);
  });

  it('temporarily fades foreground crosses/pillars obstructing the hero and restores opacity when cleared', () => {
    const resolver = new CameraOcclusionResolver3D();
    const scene = new THREE.Scene();
    const heroGroup = new THREE.Group();
    heroGroup.position.set(0, 0, 0);
    scene.add(heroGroup);

    // Narrow wooden sanctuary cross between hero (z = 0) and camera (z = 3.8) at z = 1.9
    const crossMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, opacity: 1.0, transparent: false });
    const crossMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.35), crossMat);
    crossMesh.position.set(0, 1.2, 1.9);
    crossMesh.updateMatrixWorld(true);
    scene.add(crossMesh);

    const desiredCam = new THREE.Vector3(0, 2.1, 3.8);
    resolver.resolve(scene, heroGroup, desiredCam, 0.1, true);
    resolver.resolve(scene, heroGroup, desiredCam, 0.1, true);

    expect(crossMat.transparent).toBe(true);
    expect(crossMat.opacity).toBeLessThan(0.65);

    // Move camera clear of the cross -> opacity restores cleanly to 1.0
    const clearCam = new THREE.Vector3(3.5, 2.1, 0);
    for (let i = 0; i < 12; i++) {
      resolver.resolve(scene, heroGroup, clearCam, 0.1, true);
    }
    expect(crossMat.opacity).toBeCloseTo(1.0, 2);
    expect(crossMat.transparent).toBe(false);
  });

  it('never leaks raw developer coordinates (Z =, +2.2m, [Y], [F]) in any 3D campaign objective', () => {
    const states: Partial<CampaignWorldSnapshot3D>[] = [
      {},
      { hasAidedVillagersOrCedric: true },
      { narrativePhase: 'MIDNIGHT_SIEGE' },
      { narrativePhase: 'MIDNIGHT_SIEGE', hasTalkedToKhaterineOrFought: true },
      { narrativePhase: 'MIDNIGHT_SIEGE', hasTalkedToKhaterineOrFought: true, hasVisitedApothecary: true },
      { morwennaDefeated: true },
      { currentArea: 'belltower_summit', hasInspectedBurnedBarn: true },
      { currentArea: 'inverted_cathedral', rexMalphasDefeated: true, hasForgedAlbaGris: true, astarothDefeated: true }
    ];

    for (const st of states) {
      const obj = resolveActiveCampaignObjective(makeSnapshot(st));
      expect(obj.objectiveText).not.toMatch(/Z\s*=|X\s*=|\+2\.\d+m|\[Y\]|\[F\]/i);
    }
  });

  it('defaults ThreeVisualDesignSystem to cohesive HD-2D pixel-art sprite identity', () => {
    const sys = new ThreeVisualDesignSystem();
    expect(sys.heroRigMode).toBe('billboard_hd2d');
  });
});
