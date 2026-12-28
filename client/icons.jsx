import React from 'react'

/** Line icons on a 24×24 grid. The feature icons are the ones of the SoMark website. */
const PATHS = {
  'somark-cn': 'M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21ZM14.5 9.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  'somark-global': 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9Z',
  'oxr-free': 'M13 3 5 14h6l-1 7 9-11.5h-6.5L13 3Z',
  private: 'M4 4h16v6.5H4zM4 13.5h16V20H4zM7.5 7.25h.01M7.5 16.75h.01M11 7.25h5.5M11 16.75h5.5',
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 20.5c.8-3.7 3.8-5.5 7.5-5.5s6.7 1.8 7.5 5.5',
  key: 'M9.3 11.7 3.5 17.5v3H7l1-1v-2h2v-2h2l.8-.8A5.7 5.7 0 1 0 9.3 11.7ZM16 8h.01',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  swap: 'M4 8h15l-4-4M20 16H5l4 4',
  signOut: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'm6 6 12 12M18 6 6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM12.5 7.5l4 4',
  reset: 'M4 4v5h5M4.5 9A8 8 0 1 1 4 13',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5.5M12 7.5h.01',
  alert: 'M12 4 2.8 20h18.4L12 4ZM12 10v4.5M12 17.2h.01',
  enable_text_cross_page: 'M3 4h18M3 9h12M3 15h18M3 20h12',
  enable_table_cross_page: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  enable_title_level_recognition: 'M3 5h1M3 12h1M3 19h1M8 5h13M8 12h9M8 19h6',
  keep_header_footer: 'M5 2h10l4 4v16H5zM15 2v5h4M8 9h8M8 17h8',
  enable_image_understanding: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  enable_chart_to_table: 'M3 13h3v8H3zM10.5 8h3v13h-3zM18 3h3v18h-3z',
  enable_image_ocr: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 9V7h8v2m-4-2v10m-2 0h4',
  enable_inline_image: 'M3 4h18M3 20h18M3 9h5m-5 5h5m3-6h10v8H11zM11 15l4-4 3 3 1-1 2 2',
  enable_table_image: 'M8 21H2V3h19v5M2 8h19M8 3v18M2 14h6m3-3h11v10H11zM11 19l4-4 3 3 1-1 3 3',
  enable_word_tracing: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 17l4-10 4 10m-6.6-3.5h5.2',
  enable_page_rotate: 'M3 11a9 9 0 1 1 2 7M3 6v5h5M9 8h6v8H9z',
}

/** A decorative icon: the text beside it carries the meaning. */
export function Icon({ name, size = 18 }) {
  return (
    <svg
      className="somark-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
