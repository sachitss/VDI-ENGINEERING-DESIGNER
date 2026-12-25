import type { Trade } from '../core/extra';

/** Drawing layer of each trade beside the heating plant. */
export type TradeLayer = 'OPENING' | 'STAIR' | 'SOLAR_CIRCUIT' | 'POWER' | 'AUTOMATION' | 'SECURITY' | 'DATA' | 'GARAGE' | 'CONNECTION' | 'FIRE' | 'AIR' | 'WATER' | 'CABLE_TRAY' | 'HANGER' | 'FURNITURE' | 'ESCAPE_ROUTE';
export const TRADE_LAYER: Record<Trade, TradeLayer> = { opening: 'OPENING', stair: 'STAIR', solar: 'SOLAR_CIRCUIT', power: 'POWER', auto: 'AUTOMATION', safe: 'SECURITY', data: 'DATA', garage: 'GARAGE', link: 'CONNECTION', fire: 'FIRE', air: 'AIR', water: 'WATER', tray: 'CABLE_TRAY', hanger: 'HANGER', office: 'FURNITURE', escape: 'ESCAPE_ROUTE' };
/** AutoCAD colour of each layer. */
export const TRADE_ACI: Record<TradeLayer, number> = { OPENING: 42, STAIR: 33, SOLAR_CIRCUIT: 20, POWER: 40, AUTOMATION: 200, SECURITY: 10, DATA: 94, GARAGE: 36, CONNECTION: 1, FIRE: 242, AIR: 150, WATER: 90, CABLE_TRAY: 30, HANGER: 8, FURNITURE: 9, ESCAPE_ROUTE: 104 };
