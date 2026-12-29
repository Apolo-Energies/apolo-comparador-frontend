import { Routes } from '@angular/router';
import { DataPage } from './pages/data/data';
import { SupplyPointPage } from './pages/supply-point/supply-point';
import { SelectProductPage } from './pages/select-product/select-product';
import { DocumentsPage } from './pages/documents/documents';
import { ReviewPage } from './pages/review/review';
import { SignaturePage } from './pages/signature/signature';

export const FAST_DISCHARGE_ROUTES: Routes = [
  { path: '',              redirectTo: 'data', pathMatch: 'full' },
  // La elección de luz o gas está ahora dentro del alta (conmutador del marco): la entrada antigua lleva a luz.
  { path: 'select-type',   redirectTo: 'data', pathMatch: 'full' },
  { path: 'data',          component: DataPage },
  { path: 'supply-point',  component: SupplyPointPage },
  { path: 'select-product', component: SelectProductPage },
  { path: 'documents',     component: DocumentsPage },
  { path: 'review',        component: ReviewPage },
  { path: 'signature',     component: SignaturePage },
];
