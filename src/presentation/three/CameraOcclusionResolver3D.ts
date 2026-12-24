import * as THREE from 'three';

export interface OccluderFadeRecord3D {
  material: THREE.Material;
  originalTransparent: boolean;
  originalOpacity: number;
  originalDepthWrite: boolean;
  currentOpacity: number;
  stillOccluding: boolean;
}

/**
 * Resolves 3D camera wall clipping & foreground prop/cross/facade occlusion between the camera and hero:
 * 1. Solid thick structural walls (> `pullInSizeThreshold` meters) pull the camera smoothly forward in front
 *    of the obstacle so a wall never blocks half the screen.
 * 2. Foreground props, crosses, pillars, trees, and isometric eaves between camera and hero temporarily
 *    fade to soft translucency (`targetFadeOpacity`) and smoothly restore to 1.0 when cleared.
 */
export class CameraOcclusionResolver3D {
  private raycaster = new THREE.Raycaster();
  private fadedMaterials = new Map<THREE.Material, OccluderFadeRecord3D>();
  private readonly targetFadeOpacity = 0.22;
  private readonly pullInSizeThreshold = 3.2;
  private readonly minCameraDistance = 1.45;
  private readonly wallClearance = 0.42;

  /**
   * Pure geometric helper: computes pulled-in camera position when a solid wall hit occurs at `hitDistance`.
   */
  public static computePulledInCameraPosition(
    heroAnchor: THREE.Vector3,
    desiredCamPos: THREE.Vector3,
    hitDistance: number,
    minDist: number = 1.45,
    clearance: number = 0.42
  ): THREE.Vector3 {
    const dir = desiredCamPos.clone().sub(heroAnchor);
    const totalDist = dir.length();
    if (totalDist <= 0.001 || hitDistance >= totalDist) {
      return desiredCamPos.clone();
    }
    dir.divideScalar(totalDist);
    const safeDist = THREE.MathUtils.clamp(hitDistance - clearance, Math.min(minDist, hitDistance * 0.82), totalDist);
    const pulled = heroAnchor.clone().addScaledVector(dir, safeDist);
    // Keep camera slightly elevated when pulled close so hero stays clearly framed below eye-level
    pulled.y = Math.max(pulled.y, heroAnchor.y + 0.55);
    return pulled;
  }

  private shouldIgnoreObject(obj: THREE.Object3D, ignoredRoots: Set<THREE.Object3D>): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (!curr.visible) return true;
      if (ignoredRoots.has(curr)) return true;
      const nm = curr.name || '';
      if (
        nm.startsWith('visual_billboard_hero') ||
        nm.startsWith('visual_billboard_npc') ||
        nm.startsWith('visual_billboard_enemy') ||
        nm.startsWith('visual_billboard_boss') ||
        nm.includes('Warning') ||
        nm.includes('Beacon')
      ) {
        return true;
      }
      curr = curr.parent;
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return true;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) return true;
    if ((mat as THREE.MeshBasicMaterial).blending === THREE.AdditiveBlending) return true;
    // Ignore ground planes & low curbs (`y < 0.35m` flat surfaces)
    if (mesh.geometry) {
      if (!mesh.geometry.boundingBox) {
        mesh.geometry.computeBoundingBox();
      }
      const bb = mesh.geometry.boundingBox;
      if (bb) {
        const localH = (bb.max.y - bb.min.y) * Math.abs(mesh.scale.y);
        if (localH < 0.32) return true;
      }
    }
    return false;
  }

  private estimateWorldSpan(mesh: THREE.Mesh): { spanXZ: number; heightY: number } {
    if (!mesh.geometry.boundingBox) {
      mesh.geometry.computeBoundingBox();
    }
    const bb = mesh.geometry.boundingBox;
    if (!bb) return { spanXZ: 1, heightY: 1 };
    const sx = (bb.max.x - bb.min.x) * Math.abs(mesh.scale.x);
    const sy = (bb.max.y - bb.min.y) * Math.abs(mesh.scale.y);
    const sz = (bb.max.z - bb.min.z) * Math.abs(mesh.scale.z);
    return { spanXZ: Math.max(sx, sz), heightY: sy };
  }

  /**
   * Raycasts from hero chest to desired camera position, pulls camera in before solid walls
   * (in 3rd-person mode), and fades obstructing foreground props/crosses/walls cleanly.
   */
  public resolve(
    scene: THREE.Scene,
    heroGroup: THREE.Object3D,
    desiredCamPos: THREE.Vector3,
    delta: number,
    allowCameraPullIn: boolean,
    extraIgnoredRoots: THREE.Object3D[] = []
  ): THREE.Vector3 {
    const heroAnchor = heroGroup.position.clone().add(new THREE.Vector3(0, 1.12, 0));
    const toCam = desiredCamPos.clone().sub(heroAnchor);
    const maxDist = toCam.length();
    if (maxDist <= 0.1) {
      this.updateMaterialFades(delta);
      return desiredCamPos.clone();
    }

    // Mark all previously faded materials as candidates to restore unless hit again this frame
    for (const rec of this.fadedMaterials.values()) {
      rec.stillOccluding = false;
    }

    const ignoredRoots = new Set<THREE.Object3D>([heroGroup, ...extraIgnoredRoots]);
    const dir = toCam.clone().divideScalar(maxDist);
    this.raycaster.set(heroAnchor, dir);
    this.raycaster.near = 0.25;
    this.raycaster.far = Math.max(0.3, maxDist - 0.12);

    const hits = this.raycaster.intersectObjects(scene.children, true);
    let nearestWallHitDist: number | null = null;
    const occludingMeshes: THREE.Mesh[] = [];

    for (const hit of hits) {
      if (this.shouldIgnoreObject(hit.object, ignoredRoots)) continue;
      const mesh = hit.object as THREE.Mesh;
      const { spanXZ, heightY } = this.estimateWorldSpan(mesh);

      // Large solid structural walls (> 3.2m span & > 2.2m tall) pull camera forward in 3rd-person mode
      if (allowCameraPullIn && spanXZ >= this.pullInSizeThreshold && heightY >= 2.2) {
        if (nearestWallHitDist === null || hit.distance < nearestWallHitDist) {
          nearestWallHitDist = hit.distance;
        }
      } else {
        occludingMeshes.push(mesh);
      }

      // In isometric mode (or if camera pull-in stops near a wall), also fade obstructing walls!
      if (!allowCameraPullIn && spanXZ >= this.pullInSizeThreshold) {
        occludingMeshes.push(mesh);
      }
    }

    let resolvedCamPos = desiredCamPos.clone();
    if (nearestWallHitDist !== null) {
      resolvedCamPos = CameraOcclusionResolver3D.computePulledInCameraPosition(
        heroAnchor,
        desiredCamPos,
        nearestWallHitDist,
        this.minCameraDistance,
        this.wallClearance
      );
    }

    const effectiveCamDist = resolvedCamPos.distanceTo(heroAnchor);
    for (const mesh of occludingMeshes) {
      // Only fade objects that remain between the hero and the resolved camera position
      const meshPos = new THREE.Vector3();
      mesh.getWorldPosition(meshPos);
      if (meshPos.distanceTo(heroAnchor) > effectiveCamDist + 1.2) continue;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        let rec = this.fadedMaterials.get(mat);
        if (!rec) {
          rec = {
            material: mat,
            originalTransparent: mat.transparent,
            originalOpacity: mat.opacity,
            originalDepthWrite: mat.depthWrite,
            currentOpacity: mat.opacity,
            stillOccluding: true
          };
          mat.transparent = true;
          mat.depthWrite = false;
          mat.needsUpdate = true;
          this.fadedMaterials.set(mat, rec);
        } else {
          rec.stillOccluding = true;
        }
      }
    }

    this.updateMaterialFades(delta);
    return resolvedCamPos;
  }

  private updateMaterialFades(delta: number): void {
    const fadeSpeed = 1 - Math.exp(-10 * Math.max(0.001, Math.min(0.1, delta)));
    for (const [mat, rec] of this.fadedMaterials.entries()) {
      const target = rec.stillOccluding
        ? Math.min(rec.originalOpacity, this.targetFadeOpacity)
        : rec.originalOpacity;
      rec.currentOpacity = THREE.MathUtils.lerp(rec.currentOpacity, target, fadeSpeed);
      mat.opacity = rec.currentOpacity;

      if (!rec.stillOccluding && Math.abs(rec.currentOpacity - rec.originalOpacity) < 0.02) {
        mat.opacity = rec.originalOpacity;
        mat.transparent = rec.originalTransparent;
        mat.depthWrite = rec.originalDepthWrite;
        mat.needsUpdate = true;
        this.fadedMaterials.delete(mat);
      }
    }
  }

  public dispose(): void {
    for (const [mat, rec] of this.fadedMaterials.entries()) {
      mat.opacity = rec.originalOpacity;
      mat.transparent = rec.originalTransparent;
      mat.depthWrite = rec.originalDepthWrite;
      mat.needsUpdate = true;
    }
    this.fadedMaterials.clear();
  }
}
