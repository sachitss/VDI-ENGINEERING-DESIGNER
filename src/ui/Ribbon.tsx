import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from './context';
import { tipFor } from './tips';

/** Drawn on a 24 × 24 grid; `a` parts get the accent colour. */
const ICON: Record<string, [line: string, a?: string]> = {
  photo: ['M3 7h4l2-3h6l2 3h4v13H3z', 'M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8'], film: ['M3 5h12v14H3z', 'M15 10l6-4v12l-6-4'], slides: ['M3 4h18v12H3zM12 16v4M8 21l4-1 4 1', 'M7 12V9M11 12V7M15 12v-2'],
  underlay: ['M3 4h18v16H3zM11 4v7M3 11h8M15 11h6M15 11v9', 'M8 13v5M5.500 15.500L8 18l2.500-2.500'], revit: ['M4 4h16v16H4z', 'M9 17V7h4a2.700 2.700 0 0 1 0 5.500H9M12.500 12.500L16 17'], print: ['M7 9V3h10v6M5 17H3V9h18v8h-2M7 14h10v7H7z', 'M9 17h6M9 19h4'], pdf3d: ['M5 3h9l5 5v13H5zM14 3v5h5', 'M12 10l4 2.200v4.600L12 19l-4-2.200v-4.600zM8 12.200l4 2.300 4-2.300M12 14.500V19'],
  new: ['M6 3h8l4 4v14H6zM14 3v4h4', 'M12 11v6M9 14h6'], open: ['M3 19V5h6l2 3h9v3M3 19l3-8h15l-3 8z'], save: ['M4 4h13l3 3v13H4zM8 4v5h8V4M7 20v-7h10v7'],
  undo: ['M9 6L4 11l5 5M4 11h10a5 5 0 010 9h-3'], redo: ['M15 6l5 5-5 5M20 11H10a5 5 0 000 9h3'], del: ['M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5'],
  library: ['M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14'], legend: ['M4 7h6M4 12h6M4 17h6', 'M13 7h7M13 12h7M13 17h7'], material: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M4 7.5l8 4.5 8-4.5M12 12v9'],
  manual: ['M4 5c3-1.500 6-1 8 1v14c-2-2-5-2.500-8-1zM20 5c-3-1.500-6-1-8 1v14c2-2 5-2.500 8-1z', 'M6.500 9h3M6.500 12h3M14.500 9h3M14.500 12h3'], chm: ['M5 3h14v18H5zM8 3v18', 'M11.500 9.500a2.200 2.200 0 1 1 3 2c-.8.4-1 .8-1 1.700M13.500 16v.1'],
  schema: ['M3 8h5M16 8h5M8 4v8l8-8v8z', 'M3 18h7M14 18h7M12 16a2 2 0 100 4 2 2 0 000-4'], fit: ['M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5', 'M8 8h8v8H8z'],
  front: ['M8 8l3-4h10v10l-4 3M17 8l4-4', 'M4 8h13v12H4z'], back: ['M4 8h13v12H4zM4 8l4-4M17 20l4-4M17 8l4-4', 'M8 4h13v12'], left: ['M8 4h13v12l-4 4M17 8l4-4M4 8h13v12H4', 'M4 8l4-4v12l-4 4z'],
  right: ['M4 8h13v12H4zM4 8l4-4h13', 'M17 8l4-4v12l-4 4z'], top: ['M4 8v12h13l4-4V4M17 8v12', 'M4 8l4-4h13l-4 4z'], bottom: ['M17 20V8H4v12M4 8l4-4h13v12M17 8l4-4', 'M4 20l4-4h13l-4 4z'],
  iso: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'], persp: ['M8 5h8l5 14H3zM6 12h12', 'M12 5v14'], section: ['M4 7h16v12H4z', 'M12 3v18M8 7l-4 5M12 12l-8 7M12 7l-6 7'],
  wire: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', 'M4 16.500l8-4.500 8 4.500M12 3v9'], facets: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', 'M4 7.500L12 21M20 7.500L12 21M4 7.500h16'], outline: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z'], hidden: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'],
  orbit: ['M12 9a3 3 0 100 6 3 3 0 000-6', 'M20 8c2 3-2 7-8 8s-10-1-9-4 6-6 11-6M11 3l3 3-3 3'], spin: ['M12 4v16', 'M7 7c-6 3-4 8 5 8 8 0 10-4 6-7M15 5l3 3-3.500 2.500'], plain: ['', 'M12 3l8 4.5v9L12 21l-8-4.5v-9z'], edges: ['M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', 'M12 12l8-4.5v9L12 21z'],
  glass: ['M4 9h11v11H4z', 'M9 4h11v11H9z'], symbol: ['M4 6v12l16-12v12z'], coarse: ['M3 9h12v11H3zM15 13h6v4h-6M7 9V5h4v4'], fine: ['M3 10h11v9H3zM14 12h4v5h-4M18 10.5h2.5v8H18M6 10V7h5v3M4.5 7h8M8.5 7V4M5.5 4h6', 'M5.5 12.5h6M5.5 14.5h6M5.5 16.5h6'],
  data: ['M4 6c0-3.5 16-3.5 16 0v12c0 3.5-16 3.5-16 0zM4 6c0 3.5 16 3.5 16 0M4 12c0 3.5 16 3.5 16 0'], search: ['M10 4a6 6 0 100 12 6 6 0 000-12M14.5 14.5L20 20'], product: ['M3 5h18v14H3z', 'M12 8l4 2v4l-4 2-4-2v-4z'],
  ports: ['M9 7h6v10H9z', 'M2 12h6M6 9.5L8.5 12 6 14.5M16 12h6M20 9.5l2 2.5-2 2.5'], colours: ['M12 3a9 9 0 100 18c2 0 1.5-2 1-3s0-2 2-2h3a3 3 0 003-3c0-5-4-10-9-10', 'M8 9h.1M12 7h.1M16 9h.1M7 13h.1'],
  export: ['M5 13v7h14v-7', 'M12 16V4M8 8l4-4 4 4'], import: ['M5 13v7h14v-7', 'M12 4v12M8 12l4 4 4-4'], measure: ['M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2'], clear: ['M6 6l12 12M18 6L6 18'],
  insulation: ['M4 9h16M4 15h16', 'M4 5h16M4 19h16M6 5l2 4M11 5l2 4M16 5l2 4M6 15l2 4M11 15l2 4M16 15l2 4'], structure: ['M3 20h18M4 20V5h16v15M4 9h16'], grid: ['M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16'],
  pleft: ['M3 5h18v14H3zM9 5v14', 'M5 8h2M5 11h2M5 14h2'], pright: ['M3 5h18v14H3zM15 5v14', 'M17 8h2M17 11h2M17 14h2'], pbottom: ['M3 5h18v14H3zM3 14h18', 'M6 16.5h12'],
  maindb: ['M3 5.500c0-2.800 11-2.800 11 0v11c0 2.800-11 2.800-11 0zM3 5.500c0 2.800 11 2.800 11 0M3 11c0 2.800 11 2.800 11 0', 'M18 9v8M14.500 13h7'], swap: ['M4 8h13M13 4l4 4-4 4', 'M20 16H7M11 12l-4 4 4 4'], types: ['M4 4h6v6H4zM17 4a3 3 0 100 6 3 3 0 000-6M4 20l3-6 3 6z', 'M14 14h6v6h-6z'],
  zoomin: ['M10 4a6 6 0 100 12 6 6 0 000-12M14.500 14.500L20 20', 'M10 7v6M7 10h6'], zoomout: ['M10 4a6 6 0 100 12 6 6 0 000-12M14.500 14.500L20 20', 'M7 10h6'],
  broom: ['M14 3l-3.5 9M7 11l8 3-2 7H3c2.500-2 4-5.500 4-10', 'M7 21l1.500-4M10.500 21l1-3M17 17l1 2 2 1-2 1-1 2-1-2-2-1 2-1z'],
  areaservice: ['M3 4h18v16H3z', 'M12 7.500a2 2 0 100 4 2 2 0 000-4M8 17c0-5 8-5 8 0'], areamount: ['M3 4h18v16H3z', 'M8 16l5-5M12 8a3 3 0 004 4M8 16h.1'], areamaint: ['M3 4h18v16H3z', 'M12 8v4l3 2M12 7a5 5 0 100 10 5 5 0 000-10'], areabring: ['M3 4h18v16H3z', 'M7 12h9M13 9l3 3-3 3'],
  areaproduct: ['M3 4h18v16H3z', 'M8 9h8v7H8z'], areaown: ['M3 4h18v16H3z', 'M8 16l1-3 6-6 2 2-6 6z'], areadoor: ['M3 4h18v16H3z', 'M9 17V8M9 8a8 8 0 018 8'], areahead: ['M3 20h5v-4h5v-4h5V8h3', 'M8 12V4M6 6l2-2 2 2'], areamany: ['M3 4h7v7H3zM14 4h7v7h-7zM3 14h7v6H3z', 'M17.5 14v6M14.5 17h6'], areapick: ['M3 4h18v16H3z', 'M9 8l7 4-3 1-1 3z'],
  connect: ['M3 4h6v6H3zM15 14h6v6h-6z', 'M9 7h4v10h2M11 5l2 2-2 2'], stairs: ['M3 20h4v-4h4v-4h4V8h4V4', 'M3 14L15 3M21 20H10'], 'stair-straight': ['M8 3h8v18H8zM8 7h8M8 11h8M8 15h8M8 19h8', 'M12 20V5M10 7l2-2 2 2'], 'stair-straightLanding': ['M8 3h8v18H8zM8 5h8M8 8h8M8 15h8M8 18h8', 'M12 20V5M10 7l2-2 2 2'],
  'stair-quarterLanding': ['M4 4h16v6H10v11H4zM4 10h6M13 4v6M16 4v6M4 14h6M4 18h6', 'M7 20V7h11'], 'stair-halfLanding': ['M4 3h16v18h-7V10h-2v11H4zM4 10h16M4 14h7M4 18h7M13 14h7M13 18h7', 'M7.500 20V6h9v13'],
  'stair-quarterWinder': ['M4 4h16v6H10v11H4zM10 10L4 7M10 10L7 4M13 4v6M16 4v6M4 10h6M4 14h6M4 18h6', 'M7 20c0-9 2-13 11-13'], 'stair-halfWinder': ['M4 3h16v18h-7V10h-2v11H4zM11 10L4 7M11 10L7 3M12 10V3M13 10l4-7M13 10l7-3M4 14h7M4 18h7M13 14h7M13 18h7', 'M7.500 20c0-18 9-18 9 0'],
  'stair-spiral': ['M12 3a9 9 0 100 18 9 9 0 000-18M12 12V3M12 12l7.800-4.500M12 12l7.800 4.500M12 12v9M12 12l-7.800 4.500M12 12L4.200 7.500', 'M12 10a2 2 0 100 4 2 2 0 000-4'],
  backup: ['M12 3l8 3v6c0 5-3.500 7.500-8 9-4.500-1.500-8-4-8-9V6z', 'M8.500 12l2.500 2.500 4.500-5'],
  pointer: ['M6 3l12 10-6 1 3 6-2.500 1-3-6-3.500 4z'], window: ['M4 4h3M10 4h4M17 4h3M4 20h3M10 20h4M17 20h3M4 4v3M4 10v4M4 17v3M20 4v3M20 10v4M20 17v3', 'M9 9h6v6H9z'], all: ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'], same: ['M4 4h6v6H4zM14 14h6v6h-6z', 'M14 7h6M4 17h6M14 4.500h6M4 14.500h6'],
  magnet: ['M5 4v8a7 7 0 0014 0V4h-4v8a3 3 0 01-6 0V4z', 'M5 8h4M15 8h4'], wall: ['M4 4v16M4 20h16', 'M8 8h8v8H8z'],
  points: ['M4 18h.1M20 6h.1M6 17L18 7', 'M13 6.500L18.500 6.500 17.500 12M4 16a2 2 0 100 4 2 2 0 000-4'], move: ['M12 3v18M3 12h18', 'M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'], tilt: ['M4 15h16v5H4z', 'M8 11a7 7 0 0110-6M18 2v4h-4'], auto: ['M5 5h6v6H5zM13 13h6v6h-6z', 'M14 8h5M16.500 5.500L14 8l2.500 2.500'], turn: ['M8 9h11v11H8z', 'M4 14a9 9 0 019-9M10 2l3 3-3 3'], turnback: ['M5 9h11v11H5z', 'M20 14a9 9 0 00-9-9M14 2l-3 3 3 3'], angle: ['M4 20h16M4 20L15 5', 'M13 20a9 9 0 00-3.600-7.200'],
  array: ['M3 9h5v6H3z', 'M10 9h5v6h-5zM17 9h5v6h-5z'], mirror: ['M9 6v12H3z', 'M15 6v12h6zM12 3v3M12 8v3M12 13v3M12 18v3'],
  aleft: ['M7 5h12v5H7zM7 14h7v5H7z', 'M4 3v18'], amidx: ['M5 5h14v5H5zM8 14h8v5H8z', 'M12 2v20'], aright: ['M5 5h12v5H5zM10 14h7v5h-7z', 'M20 3v18'],
  aback: ['M5 7h5v12H5zM14 7h5v7h-5z', 'M3 4h18'], amidy: ['M5 5h5v14H5zM14 8h5v8h-5z', 'M2 12h20'], afront: ['M5 5h5v12H5zM14 10h5v7h-5z', 'M3 20h18'],
  spreadx: ['M3 7h4v10H3zM10 7h4v10h-4zM17 7h4v10h-4z', 'M7 20h3M14 20h3'], spready: ['M7 3h10v4H7zM7 10h10v4H7zM7 17h10v4H7z', 'M20 7v3M20 14v3'], spreadz: ['M7 3h10v4H7zM7 10h10v4H7zM7 17h10v4H7z', 'M4 7v3M4 14v3'],
  mirrorline: ['M4 8l5 4-5 4zM20 8l-5 4 5 4z', 'M12 3v18M10 5l2-2 2 2'], gap: ['M3 7h5v10H3zM16 7h5v10h-5z', 'M8.500 12h7M10.500 10l-2 2 2 2M13.500 10l2 2-2 2'], between: ['M3 5h6v6H3zM15 13h6v6h-6z', 'M9 8h9v5'],
  dims: ['M4 5v14M20 5v14', 'M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3'], pin: ['M9 3h6l-1 7 3 3H7l3-3z', 'M12 13v8'], text: ['M5 6V4h14v2M12 4v16M9 20h6'], space: ['M4 4h3M10 4h4M17 4h3M4 20h3M10 20h4M17 20h3M4 4v3M4 10v4M4 17v3M20 4v3M20 10v4M20 17v3', 'M8 8h8v8H8z'],
  hard: ['M4 4h10v10H4z', 'M10 10h10v10H10z'], soft: ['M3 6h7v12H3zM14 6h7v12h-7z', 'M12 4v3M12 10v4M12 17v3'], params: ['M4 7h16M4 12h16M4 17h16', 'M9 5v4M15 10v4M7 15v4'],
  group: ['M3 3h18v18H3z', 'M6 6h6v6H6zM12 12h6v6h-6z'], subgroup: ['M3 3h18v18H3z', 'M6 6h12v7H6zM8 8h3v3H8zM13 8h3v3h-3z'], bundle: ['M4 8l8-4 8 4v8l-8 4-8-4z', 'M4 12l8 4 8-4M12 8v12'], ungroup: ['M3 3h8v8H3zM13 13h8v8h-8z', 'M14 10l6-6M16 4h4v4'],
  insert: ['M3 5h10v14H3z', 'M17 9v6M14 12h6'], sun: ['M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', 'M12 8a4 4 0 100 8 4 4 0 000-8'], moon: ['M19 14.500A8 8 0 119.500 5a6.500 6.500 0 009.500 9.500z'], screen: ['M3 4h18v12H3zM8 20h8M12 16v4', 'M12 4v12'],
  hcurve: ['M4 4v16h16', 'M5 7c6 1 10 5 14 11'], hpump: ['M4 4v16h16', 'M5 8c7 0 11 3 13 9M5 19c6 0 10-5 13-13'], hflow: ['M4 4v16h16', 'M5 19c9-1 12-6 13-13'], hkvs: ['M4 4h16v16H4z', 'M4 14l10-10M4 20L20 4M10 20l10-10'], hrelief: ['M8 13h8l-8 8h8zM12 13V9', 'M12 9l-3-2 6-2-6-2M3 17h4M17 17h4'],
  // One symbol per VDI 3805 part
  p2: ['M4 9v9l8-4.500 8 4.500V9l-8 4.500z', 'M12 13V6M8 6h8'], p3: ['M6 3h12v18H6z', 'M12 9c3 3 3 7 0 8-3-1-3-4 0-8'], p4: ['M12 4a8 8 0 100 16 8 8 0 000-16', 'M7 7l12.500 5L7 17z'], p5: ['M4 4h16v16H4z', 'M4 4l16 16M20 4L4 20M8 8h8v8H8z'],
  p6: ['M4 6h16v12H4z', 'M8 6v12M12 6v12M16 6v12'], p7: ['M12 4a8 8 0 100 16 8 8 0 000-16', 'M12 12c0-5 4-5 4-2s-4 2-4 2c5 0 5 4 2 4s-2-4-2-4c0 5-4 5-4 2s4-2 4-2c-5 0-5-4-2-4s2 4 2 4'], p11: ['M4 4h16v16H4z', 'M4 20L20 4'], p14: ['M3 6h18v12H3z', 'M6 10h12M6 14h12'],
  p16: ['M3 7h18M3 17h18M12 7v10', 'M7 15l10-6'], p17: ['M4 11h10v4H4zM14 11c4 0 5 2 5 5M9 11V8', 'M5 8h8M19 19v2'], p18: ['M3 5h18v14H3z', 'M6 8h12v3H6v3h12v3H6'], p19: ['M3 20L8 9h13l-5 11z', 'M8 15h10M5 3v3M2 5l2 1.500M9 3L7.500 5'], p20: ['M7 6c0-3 10-3 10 0v12c0 3-10 3-10 0z', 'M9 10h6M9 14h6'],
  p21: ['M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11', 'M9 15a3 3 0 003 3'], p22: ['M3 5h18v14H3z', 'M9 8a4 4 0 100 8 4 4 0 000-8M16 9v6M19 9v6'], p23: ['M3 6h18v12H3z', 'M6 9l12 6M18 9L6 15'], p24: ['M7 4h10v8H7zM12 12v4', 'M5 20l7-4 7 4z'], p29: ['M4 8h9a4 4 0 014 4v8M4 13h7v7', 'M4 6v9M9 20h10'],
  p32: ['M3 8h18v4H3z', 'M6 12v8M10 12v8M14 12v8M18 12v8'], p35: ['M3 7h18M3 17h18', 'M6 15l5-6M13 15l5-6'], p38: ['M4 6h16l-5 6v8H9v-8z', 'M8 9h8'], p45: ['M3 10h18c0 5-3 8-9 8s-9-3-9-8', 'M12 10V5h4'], p99: ['M4 4h7v7H4zM13 13h7v7h-7z', 'M13 4h7v7h-7zM4 13h7v7H4z'],
  house: ['M4 11v9h16v-9M2 12l10-8 10 8', 'M10 20v-6h4v6'], floor: ['M3 4h18v16H3zM11 4v9M3 13h8M15 13h6', 'M11 13a4 4 0 014 4'], room: ['M3 4h18v16H3z', 'M7 8h10v8H7zM12 10v4M10 12h4'], door: ['M4 20h3M17 20h3M7 20V6', 'M7 6a14 14 0 0110 14'], pane: ['M5 4h14v16H5z', 'M12 4v16M5 12h14'],
  floorheat: ['M3 4h18v16H3z', 'M6 17V8h3v7h3V8h3v7h3V7'], manifold: ['M3 6h18v4H3zM3 14h18v4H3z', 'M6 10v3M10 10v3M14 10v3M18 10v3M6 18v3M10 18v3M14 18v3M18 18v3'], shaft: ['M4 4h16v16H4z', 'M9 9a2 2 0 100 4 2 2 0 000-4M15 9a2 2 0 100 4 2 2 0 000-4'],
  washer: ['M4 3h16v18H4zM4 7h16M7 5h3', 'M12 9.5a4.500 4.500 0 100 9 4.500 4.500 0 000-9'], dryer: ['M4 3h16v18H4zM4 7h16M7 5h3', 'M9 11c2 1.500 0 3 0 6M12 11c2 1.500 0 3 0 6M15 11c2 1.500 0 3 0 6'], sink: ['M3 10h18c0 5-3 8-9 8s-9-3-9-8', 'M12 10V5h4'], freezer: ['M6 3h12v18H6zM6 10h12M8.500 6v2M8.500 12v3', 'M13 13v5M11 14l4 3M15 14l-4 3'], shelf: ['M4 3v18M20 3v18', 'M4 7h16M4 13h16M4 19h16'],
  eplan: ['M4 3h16v18H4zM8 7h8M8 11h3', 'M14 10l-3 5h3l-1 4 4-6h-3l1-3z'], equip: ['M3 20V9l9-6 9 6v11z', 'M9 13h2v3H9zM15 11v5M13 13.500h4'], eboard: ['M5 3h14v18H5z', 'M8 7h2v4H8zM11 7h2v4h-2zM14 7h2v4h-2zM8 14h8M8 17h8'],
  esocket: ['M4 4h16v16H4z', 'M12 8a4 4 0 100 8 4 4 0 000-8M10.500 12h.1M13.500 12h.1'], eswitch: ['M4 4h16v16H4z', 'M8 7h8v10H8zM8 12h8'], elight: ['M9 17h6M10 20h4M8 13a5 5 0 118 0c-1 1-1 2-1 4H9c0-2 0-3-1-4z', 'M12 2v1M4 9h1M19 9h1M6 4l1 1M18 4l-1 1'],
  erack: ['M4 3h16v18H4z', 'M7 7h10M7 11h10M7 15h10M16 18h1'], estation: ['M3 5h18v14H3z', 'M6 8h6v4H6zM15 8h3M15 11h3M6 16h.1M9 16h.1M12 16h.1M15 16h.1M18 16h.1'], ecamera: ['M3 7l12-3 2 6-12 3zM17 6l4 1-1 4-3-1', 'M8 12v5H4M4 14v6'],
  efuse: ['M3 5h18M3 10h18M3 15h18M3 20h18', 'M8 5v15M15 5v15'], epoints: ['M4 6h4v4H4zM4 14h4v4H4zM16 10h4v4h-4z', 'M8 8h4v8H8M12 12h4'], enet: ['M9 3h6v5H9zM3 16h5v5H3zM16 16h5v5h-5z', 'M12 8v4M5.500 16v-4h13v4'],
  tower: ['M5 21V3h14v18M3 21h18', 'M8 6h2v2H8zM14 6h2v2h-2zM8 11h2v2H8zM14 11h2v2h-2zM10 21v-5h4v5'], ducts: ['M2 5h20v5H9v11H4V10H2z', 'M13 14h9M13 17h9M13 20h9M12 5v5M17 5v5'], runline: ['M3 19h8V7h10', 'M1 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M9 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M19 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0'],
  climate: ['M2 5h20v8H2z', 'M5 10h14M6 16c0 2-2 2-2 4M12 16c0 2-2 2-2 4M18 16c0 2-2 2-2 4'], accassette: ['M3 6h18v5H3z', 'M6 11l-3 5M18 11l3 5M8 8.5h8M12 13v5M10 16l2 2 2-2'], acout: ['M3 4h18v15H3zM5 21h3M16 21h3', 'M10 7a4.500 4.500 0 100 9 4.500 4.500 0 000-9M10 7v9M5.500 11.500h9M17 8h2M17 11h2M17 14h2'],
  traysys: ['M2 7h20v3H2zM2 15h20v3H2z', 'M6 3v4M18 3v4M6 10v5M18 10v5M4 8.500h16M4 16.500h16'], firesafe: ['M12 2l8 3v6c0 5-3.500 9-8 11-4.500-2-8-6-8-11V5z', 'M12 7c2.500 2.500 3.500 4 3.500 6a3.500 3.500 0 01-7 0c0-1.500 1-2.500 1.500-3 .5 1 1 1 1.500 1 0-1.500-.5-2.500.5-4'], exitway: ['M3 3h9v18H3z', 'M8 12h13M17 8l4 4-4 4'], extinguisher: ['M8 9h8v12H8zM10 9V6h4v3', 'M10 5h4M14 6l4-2M8 13h8'],
  schedule: ['M3 4h18v16H3zM3 9h18M3 14h18', 'M9 4v16'], garage: ['M3 20V9l9-5 9 5v11', 'M6 20v-8h12v8M6 14.500h12M6 17h12'],
  solarloop: ['M3 3h8l-2 5H1zM14 10h7v11h-7z', 'M10 5h7.500v5M5 8v10h9M16 14h3M16 17h3'], sunpath: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'], laying: ['M3 5h5v6H3zM10 5h5v6h-5zM3 13h5v6H3zM10 13h5v6h-5z', 'M17.5 8H22M19.8 5.8v4.4'], pvstring: ['M3 6h4v4H3zM10 6h4v4h-4zM17 6h4v4h-4z', 'M7 8h3M14 8h3M5 10v5h14v-5M12 15v5'],
  'roof-flat': ['M4 9h16v11H4zM3 6h18v3H3z'], 'roof-mono': ['M4 13v7h16V7', 'M2 14L22 5'], 'roof-gable': ['M5 12v8h14v-8', 'M2 13l10-8 10 8'], 'roof-hip': ['M4 14v6h16v-6', 'M2 14L7 6h10l5 8zM7 6l3 8M17 6l-3 8'], 'roof-halfhip': ['M5 13v7h14v-7', 'M2 14l6-6h8l6 6M8 8l4-4 4 4'],
  'roof-tent': ['M4 14v6h16v-6', 'M2 14l10-9 10 9zM12 5v9'], 'roof-mansard': ['M5 14v6h14v-6', 'M3 14l3-7 6-3 6 3 3 7'], chimney: ['M8 21V7h8v14M6 7h12V4H6z', 'M3 21l18-6'], pv: ['M6 5h15l-3 14H3z', 'M11 5L8 19M16 5l-3 14M4.500 12h15'],
  complete: ['M4 5h9M4 10h9M4 15h6', 'M17 12v8M13 16h8'], pipes: ['M3 8h11v13', 'M3 14h5v7M18 3v8h3'], device: ['M5 5h14v14H5z', 'M12 8v5M12 15.500v.1'],
  lang: ['M12 3a9 9 0 100 18 9 9 0 000-18M3 12h18M12 3c-6 5-6 13 0 18M12 3c6 5 6 13 0 18'], keys: ['M3 7h18v11H3zM6 10h1M10 10h1M14 10h1M18 10h.1M6 13h1M18 13h.1M9 15.5h6'], info: ['M12 3a9 9 0 100 18 9 9 0 000-18', 'M12 11v6M12 7.5v.1'],
};
export type IconName = keyof typeof ICON & string;
export const RibbonIcon = ({ name }: { name: string }) => { const [l, a] = ICON[name]!; return <svg viewBox="0 0 24 24" className="ri" aria-hidden><path d={l} />{a && <path d={a} className="a" />}</svg>; };

export interface Command {
  icon: string;
  label: string;
  run: () => void;
  /** Shown behind the label in the tooltip. */
  key?: string;
  big?: boolean;
  on?: boolean;
  /** Tooltip instead of the label. */
  hint?: string;
  /** Reason why the command is not available now. */
  off?: string | false;
}
export interface RibbonTab { id: string; label: string; groups: RibbonGroup[] }
/** `fields` are drawn in front of the buttons. */
export interface RibbonGroup { label: string; items: Command[]; fields?: ReactNode }

/** Groups of large buttons and columns of three small ones, in the order of the list. */
function Group({ label, items, fields, tab, tipOf }: RibbonGroup & { tab: string; tipOf: (tab: string, c: Command) => string }) {
  const blocks: Command[][] = [];
  for (const c of items) { const last = blocks[blocks.length - 1]; if (!c.big && last && !last[0]!.big && last.length < 3) last.push(c); else blocks.push([c]); }
  const button = (c: Command) => (
    <button key={c.label} className={c.big ? 'rb big' : 'rb'} aria-pressed={c.on} disabled={!!c.off} data-tip={JSON.stringify([c.label, c.key ?? '', tipOf(tab, c), c.off || ''])} onClick={c.run}><RibbonIcon name={c.icon} /><span>{c.label}</span></button>
  );
  return <div className="rgroup" role="group" aria-label={label}><div className="ritems">{fields}{blocks.map((b, i) => (b[0]!.big ? button(b[0]!) : <div className="rcol" key={i}>{b.map(button)}</div>))}</div><div className="rlabel">{label}</div></div>;
}

export function Ribbon({ tabs, quick, collapsed, setCollapsed }: { tabs: RibbonTab[]; quick: Command[]; collapsed: boolean; setCollapsed: (c: boolean) => void }) {
  const { t, lang } = useApp();
  const [tab, setTab] = useState(tabs[0]!.id);
  const [tip, setTip] = useState<{ text: [label: string, key: string, tip: string, off: string]; x: number; y: number } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const over = useRef<Element | null>(null);
  const timer = useRef(0);
  const close = () => { clearTimeout(timer.current); over.current = null; setTip(null); };
  /** Shows the tooltip of the button at this place. Buttons that are off send no events themselves, so the place is compared. */
  const point = (x: number, y: number) => {
    const at = [...body.current!.querySelectorAll('[data-tip]')].find((e) => { const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }) ?? null;
    if (at === over.current) return;
    const quick = !!tip;
    close();
    over.current = at;
    if (at) timer.current = window.setTimeout(() => show(at), quick ? 60 : 450);
  };
  const show = (at: Element) => { const r = at.getBoundingClientRect(); setTip({ text: JSON.parse((at as HTMLElement).dataset.tip!), x: Math.max(8, Math.min(r.left, innerWidth - 330)), y: body.current!.getBoundingClientRect().bottom + 4 }); };
  useEffect(() => { close(); return () => clearTimeout(timer.current); }, [tab, collapsed]);
  const tipOf = (id: string, c: Command) => c.hint ?? tipFor(id, c.label, lang);
  const now = tabs.find((x) => x.id === tab) ?? tabs[0]!;
  const move = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const i = (tabs.indexOf(now) + d + tabs.length) % tabs.length;
    setTab(tabs[i]!.id);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="ribbon">
      <div className="rbar">
        <div className="quick">{quick.map((c) => <button key={c.label} disabled={!!c.off} title={c.key ? `${c.label} (${c.key})` : c.label} aria-label={c.label} onClick={c.run}><RibbonIcon name={c.icon} /></button>)}</div>
        <div className="rtabs" role="tablist" aria-label={t('Menüband', 'Ribbon')} onKeyDown={move}>
          {tabs.map((x) => <button key={x.id} role="tab" data-tab={x.id} tabIndex={x === now ? 0 : -1} aria-selected={x === now} onClick={() => { setTab(x.id); setCollapsed(false); }} onDoubleClick={() => setCollapsed(!collapsed)}>{x.label}</button>)}
        </div>
        <button className="rfold" title={t('Menüband ein- oder ausklappen (Strg+F1)', 'Show or hide the ribbon (Ctrl+F1)')} aria-label={t('Menüband ein- oder ausklappen', 'Show or hide the ribbon')} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}><svg viewBox="0 0 24 24" className="ri" aria-hidden><path d={collapsed ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'} /></svg></button>
      </div>
      {!collapsed && <div ref={body} className="rbody" role="tabpanel" aria-label={now.label} onPointerMove={(e) => { if (e.pointerType === 'mouse') point(e.clientX, e.clientY); }} onPointerLeave={close} onPointerDown={close} onFocus={(e) => { if (e.target.matches('[data-tip]:focus-visible')) { close(); show(e.target); } }} onBlur={close}>{now.groups.map((g) => <Group key={`${now.id} ${g.label}`} {...g} tab={now.id} tipOf={tipOf} />)}</div>}
      {tip && <div className="tip" role="tooltip" style={{ left: tip.x, top: tip.y }}><b>{tip.text[0]}{tip.text[1] && <kbd>{tip.text[1]}</kbd>}</b>{tip.text[2] && <p>{tip.text[2]}</p>}{tip.text[3] && <p className="why">{t('Jetzt nicht möglich', 'Not available now')}: {tip.text[3]}</p>}</div>}
    </div>
  );
}
