import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import './styles/app.css';
import { initPrefs, usePrefs } from './lib/prefs';
import { preloadPieces } from './lib/pieceRaster';
import { pieceSrc } from './lib/pieceFace';

initPrefs();

// Piece bitmaps for the current face setting first, then the other knight.
{
  const faces = usePrefs.getState().faces;
  const codes = ['w', 'b'].flatMap((c) => ['P', 'N', 'B', 'R', 'Q', 'K'].map((t) => c + t));
  void preloadPieces([...codes.map((c) => pieceSrc(c, faces)), pieceSrc('wN', !faces), pieceSrc('bN', !faces)]);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);
