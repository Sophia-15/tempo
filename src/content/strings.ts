import { lang } from '../lib/i18n';
import { strings as en, type Strings } from './strings.en';
import { strings as pt } from './strings.pt';

export type { MoveInfo } from './strings.en';
export const t: Strings = lang === 'pt' ? pt : en;
