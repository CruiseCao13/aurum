import {createRoot} from 'react-dom/client';
import {configurePdf} from './finance/evidence.ts';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import LocalWorkspace from './LocalWorkspace.tsx';
import './style.css';

// A native install has its own encrypted local vault and no cloud login.
configurePdf(pdfWorkerUrl);
createRoot(document.getElementById('root')!).render(<LocalWorkspace/>);
