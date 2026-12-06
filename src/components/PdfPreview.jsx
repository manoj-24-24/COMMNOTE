import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export default function PdfPreview({ base64, title }) {
  const containerRef = useRef(null);
  const [state, setState] = useState({ status: 'idle', message: '' });

  useEffect(() => {
    if (!base64) return undefined;
    let cancelled = false;
    setState({ status: 'loading', message: 'Rendering PDF preview…' });
    const container = containerRef.current;
    if (container) container.innerHTML = '';

    (async () => {
      try {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
        if (cancelled) return;
        const pages = Math.min(doc.numPages, 12);
        for (let pageNumber = 1; pageNumber <= pages; pageNumber += 1) {
          const page = await doc.getPage(pageNumber);
          if (cancelled) return;
          const viewport = page.getViewport({ scale: 1.4 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const context = canvas.getContext('2d');
          await page.render({ canvasContext: context, viewport }).promise;
          if (cancelled) return;
          canvas.className = 'pdf-page';
          if (container) container.appendChild(canvas);
        }
        setState({ status: 'ready', message: `${doc.numPages} page${doc.numPages === 1 ? '' : 's'}` });
      } catch (error) {
        console.error(error);
        setState({ status: 'error', message: 'The PDF preview could not be rendered. Export the file and open it with your PDF viewer.' });
      }
    })();

    return () => {
      cancelled = true;
      if (container) container.innerHTML = '';
    };
  }, [base64]);

  return (
    <div className="pdf-preview">
      <div className="pdf-preview-bar">
        <span>{title || 'PDF preview'}</span>
        <span className={state.status === 'error' ? 'pdf-status error' : 'pdf-status'}>
          {state.status === 'loading' ? 'Generating…' : state.message}
        </span>
      </div>
      <div className="pdf-preview-scroll" ref={containerRef}>
        {state.status === 'loading' ? <div className="pdf-loading">Building your PDF preview…</div> : null}
        {state.status === 'error' ? <div className="pdf-loading">{state.message}</div> : null}
      </div>
    </div>
  );
}
