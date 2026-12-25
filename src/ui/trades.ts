import type { Trade } from '../core/extra';

/** Names of the trades beside the heating plant, in the order of the switches. */
export const TRADES: [Trade, de: string, en: string][] = [['opening', 'Türen, Fenster', 'Doors, windows'], ['stair', 'Treppen', 'Stairs'], ['solar', 'Solarkreis', 'Solar circuit'], ['power', 'Elektro', 'Electrical'], ['auto', 'Automation', 'Automation'], ['safe', 'Sicherheit', 'Security'], ['data', 'Daten', 'Data'], ['link', 'Verbindungen', 'Connections'], ['garage', 'Garage', 'Garage'], ['fire', 'Brandschutz', 'Fire protection'], ['air', 'Lüftung', 'Ventilation'], ['water', 'Sanitär', 'Plumbing'], ['tray', 'Kabeltrassen', 'Cable trays'], ['hanger', 'Halterungen', 'Hangers'], ['office', 'Einrichtung', 'Furniture']];
