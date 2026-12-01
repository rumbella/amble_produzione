// Netlify Function: risponde su /api/now-playing usando la logica di api/now-playing.ts
import { GET } from '../../api/now-playing';

export default () => GET();

export const config = { path: '/api/now-playing' };
