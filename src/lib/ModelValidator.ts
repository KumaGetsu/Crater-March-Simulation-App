import * as THREE from 'three';
import { VALID_SUBSPECIES, ValidSubspecies, normalizeSubspecies } from './dinoNames';
import { sysLogger } from './logger';
import { Dino } from '../types';
import { gltfCache, animationsCache } from './ModelManager';

export interface ModelValidationResult {
    subspecies: string;
    valid: boolean;
    errors: string[];
    warnings: string[];
    stats: {
        meshCount: number;
        skinnedMeshCount: number;
        vertexCount: number;
        boneCount: number;
        animationCount: number;
        clips: string[];
        boundingBox: {
            min: { x: number; y: number; z: number };
            max: { x: number; y: number; z: number };
            size: { x: number; y: number; z: number };
        };
        boundingSphereRadius: number;
        materialType: string;
        hasTexture: boolean;
    };
}

export interface EcosystemValidationSummary {
    totalCharacters: number;
    validSubspeciesCount: number;
    invalidSubspeciesCount: number;
    modelsCachedCount: number;
    modelsPendingCount: number;
    subspeciesBreakdown: Record<string, number>;
    status: 'ALL_MODELS_READY' | 'MODELS_LOADING' | 'MISSING_MODELS' | 'EMPTY';
    issues: string[];
}

/**
 * Validates a loaded Three.js GLTF model to verify geometry, skinning,
 * bounding bounds, textures, and required animation clips.
 */
export function validateLoadedModel(
    subspecies: string,
    modelScene: THREE.Group,
    animations: THREE.AnimationClip[]
): ModelValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    let meshCount = 0;
    let skinnedMeshCount = 0;
    let totalVertices = 0;
    let totalBones = 0;
    let primaryMatType = 'unknown';
    let hasTexture = false;

    if (!modelScene) {
        errors.push(`Model scene for ${subspecies} is null or undefined.`);
        const emptyResult: ModelValidationResult = {
            subspecies,
            valid: false,
            errors,
            warnings,
            stats: {
                meshCount: 0,
                skinnedMeshCount: 0,
                vertexCount: 0,
                boneCount: 0,
                animationCount: 0,
                clips: [],
                boundingBox: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, size: { x: 0, y: 0, z: 0 } },
                boundingSphereRadius: 0,
                materialType: 'none',
                hasTexture: false
            }
        };
        sysLogger.log('ERROR', `[ModelValidator] Model scene is missing for ${subspecies}`, emptyResult);
        return emptyResult;
    }

    modelScene.traverse((child: any) => {
        if (child.isMesh) {
            meshCount++;
            if (child.isSkinnedMesh) {
                skinnedMeshCount++;
                if (child.skeleton && Array.isArray(child.skeleton.bones)) {
                    totalBones = Math.max(totalBones, child.skeleton.bones.length);
                }
            }

            if (child.geometry && child.geometry.attributes && child.geometry.attributes.position) {
                totalVertices += child.geometry.attributes.position.count;
            }

            if (child.material) {
                primaryMatType = child.material.type || 'unknown';
                if (child.material.map) {
                    hasTexture = true;
                }
            }
        }
        if (child.isBone) {
            totalBones = Math.max(totalBones, 1);
        }
    });

    if (meshCount === 0) {
        errors.push(`Model ${subspecies} contains no meshes.`);
    }
    if (totalVertices === 0) {
        errors.push(`Model ${subspecies} has 0 vertex count.`);
    }

    // Measure bounding box and bounding sphere
    const box = new THREE.Box3().setFromObject(modelScene);
    const size = box.getSize(new THREE.Vector3());
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);

    if (size.x <= 0 && size.y <= 0 && size.z <= 0) {
        errors.push(`Model ${subspecies} has zero bounding dimensions.`);
    }

    // Animation validation
    const clips = (animations || []).map(a => a.name);
    const requiredAnims = ['idle', 'walk', 'attack', 'dead'];
    for (const req of requiredAnims) {
        const found = clips.some(c => c.toLowerCase().includes(req));
        if (!found) {
            warnings.push(`Model ${subspecies} missing standard '${req}' animation clip.`);
        }
    }

    const isValid = errors.length === 0;

    const result: ModelValidationResult = {
        subspecies,
        valid: isValid,
        errors,
        warnings,
        stats: {
            meshCount,
            skinnedMeshCount,
            vertexCount: totalVertices,
            boneCount: totalBones,
            animationCount: clips.length,
            clips,
            boundingBox: {
                min: { x: box.min.x, y: box.min.y, z: box.min.z },
                max: { x: box.max.x, y: box.max.y, z: box.max.z },
                size: { x: size.x, y: size.y, z: size.z }
            },
            boundingSphereRadius: sphere.radius,
            materialType: primaryMatType,
            hasTexture
        }
    };

    if (!isValid) {
        sysLogger.log('ERROR', `[ModelValidator] Model '${subspecies}' validation failed!`, { errors, warnings, stats: result.stats });
    }

    return result;
}

/**
 * Inspects all characters currently in the ecosystem to verify their
 * 3D model assignments, loading status, and cache readiness.
 */
export function validateEcosystemCharacters(dinos: Dino[]): EcosystemValidationSummary {
    const issues: string[] = [];
    const subspeciesBreakdown: Record<string, number> = {};
    let validSubspeciesCount = 0;
    let invalidSubspeciesCount = 0;
    let modelsCachedCount = 0;
    let modelsPendingCount = 0;

    for (const dino of dinos) {
        const raw = dino.subspecies;
        const norm = normalizeSubspecies(raw, dino.species);
        subspeciesBreakdown[norm] = (subspeciesBreakdown[norm] || 0) + 1;

        if (VALID_SUBSPECIES.includes(norm as ValidSubspecies)) {
            validSubspeciesCount++;
        } else {
            invalidSubspeciesCount++;
            issues.push(`Dino ${dino.id} (${dino.name}) has unmapped subspecies '${raw}'`);
        }

        if (gltfCache && gltfCache[norm]) {
            modelsCachedCount++;
        } else {
            modelsPendingCount++;
        }
    }

    let status: EcosystemValidationSummary['status'] = 'ALL_MODELS_READY';
    if (dinos.length === 0) {
        status = 'EMPTY';
    } else if (modelsPendingCount > 0) {
        status = 'MODELS_LOADING';
    } else if (invalidSubspeciesCount > 0) {
        status = 'MISSING_MODELS';
    }

    const summary: EcosystemValidationSummary = {
        totalCharacters: dinos.length,
        validSubspeciesCount,
        invalidSubspeciesCount,
        modelsCachedCount,
        modelsPendingCount,
        subspeciesBreakdown,
        status,
        issues
    };

    return summary;
}

/**
 * Checks client WebGL capabilities and registers context event listeners.
 */
export function checkWebGLSupport(canvas?: HTMLCanvasElement | null): { supported: boolean; details: any } {
    if (typeof window === 'undefined') {
        return { supported: false, details: 'SSR / non-browser environment' };
    }

    try {
        const testCanvas = canvas || document.createElement('canvas');
        const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');

        if (!gl) {
            sysLogger.log('ERROR', '[WebGL] Hardware accelerated WebGL is not available on this device.');
            return { supported: false, details: 'No WebGL context could be obtained' };
        }

        const debugInfo = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
        const vendor = debugInfo ? (gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : 'Generic';
        const renderer = debugInfo ? (gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : 'Generic';
        const maxTextureSize = (gl as WebGLRenderingContext).getParameter((gl as WebGLRenderingContext).MAX_TEXTURE_SIZE);

        const details = {
            version: (gl as WebGLRenderingContext).getParameter((gl as WebGLRenderingContext).VERSION),
            vendor,
            renderer,
            maxTextureSize,
            shadingLanguageVersion: (gl as WebGLRenderingContext).getParameter((gl as WebGLRenderingContext).SHADING_LANGUAGE_VERSION)
        };

        return { supported: true, details };
    } catch (err) {
        sysLogger.log('ERROR', '[WebGL] Exception while probing WebGL support', err);
        return { supported: false, details: String(err) };
    }
}
