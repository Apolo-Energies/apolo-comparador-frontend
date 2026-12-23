import { Routes } from '@angular/router';
import { DataPage } from './pages/data/data';
import { SupplyPointPage } from './pages/supply-point/supply-point';
import { SelectProductPage } from './pages/select-product/select-product';
import { DocumentsPage } from './pages/documents/documents';
import { ReviewPage } from './pages/review/review';
import { SignaturePage } from './pages/signature/signature';

export const FAST_DISCHARGE_ROUTES: Routes = [
  { path: '',              redirectTo: 'data', pathMatch: 'full' },
  // Antes había una pantalla para elegir luz o gas; ahora se elige dentro del alta (18-12-2026).
  { path: 'select-type',   redirectTo: 'data', pathMatch: 'full' },
  { path: 'data',          component: DataPage },
  { path: 'supply-point',  component: SupplyPointPage },
  { path: 'select-product', component: SelectProductPage },
  { path: 'documents',     component: DocumentsPage },
  { path: 'review',        component: ReviewPage },
  { path: 'signature',     component: SignaturePage },
];
