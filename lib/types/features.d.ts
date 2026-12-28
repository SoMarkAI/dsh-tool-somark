import type { SomarkFeatureConfig } from './types.ts';
/**
 * Default feature switches (the SoMark workbench defaults). The plugin page reads them too, so this
 * file must stay free of Node.js imports.
 */
export declare const DEFAULT_FEATURE_CONFIG: SomarkFeatureConfig;
/** The one switch the OXR Free API applies; it ignores the others. */
export declare const OXR_FEATURES: ReadonlySet<keyof SomarkFeatureConfig>;
