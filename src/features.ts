import type { SomarkFeatureConfig } from './types.ts'

/**
 * Default feature switches (the SoMark workbench defaults). The plugin page reads them too, so this
 * file must stay free of Node.js imports.
 */
export const DEFAULT_FEATURE_CONFIG: SomarkFeatureConfig = {
  enable_text_cross_page: false,
  enable_table_cross_page: false,
  enable_title_level_recognition: false,
  enable_inline_image: true,
  enable_table_image: true,
  enable_image_understanding: true,
  enable_chart_to_table: false,
  enable_image_ocr: false,
  keep_header_footer: false,
  enable_page_rotate: false,
  enable_word_tracing: false,
}

/** The one switch the OXR Free API applies; it ignores the others. */
export const OXR_FEATURES: ReadonlySet<keyof SomarkFeatureConfig> = new Set(['keep_header_footer'])
