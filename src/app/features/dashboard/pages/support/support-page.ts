import { ActivatedRoute } from '@angular/router';
import { TabOption } from '../../../../shared/ui/tabs/tabs';
import { SupportTicketFormComponent } from './components/support-ticket-form/support-ticket-form';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, ViewChild, computed, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ApoloIcons, chevronDownIcon, InfoIcon, SearchIcon, XIcon, UiIconSource } from '@apolo-energies/icons';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, LucideAngularModule, X } from 'lucide-angular';
import { environment } from '../../../../../environments/environment';
import { ProviderService } from '../../../../core/services/provider.service';
import { BrandLoaderComponent } from '../../../../shared/components/brand-loader/brand-loader.component';
import { SupportTopic, SUPPORT_TOPICS, SUPPORT_FAQS, WHATSAPP_NUMBERS, TARIFF_PROVIDER_ID, youtubeThumbnail } from './support-page.helpers';
import { Provider, Product, Tariff } from '../../../../core/models/provider.model';
import { GasApoloProductService } from '../../../../core/services/gas-apolo-product.service';

@Component({
  selector: 'app-support-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './support-page.html',
  styleUrl: './support-page.scss',
  imports: [SupportTicketFormComponent, ApoloIcons, BrandLoaderComponent, LucideAngularModule],
})
export class SupportPageComponent {
  private sanitizer       = inject(DomSanitizer);
  private route           = inject(ActivatedRoute);
  private providerService = inject(ProviderService);

  readonly topics     = SUPPORT_TOPICS;
  readonly faqs       = SUPPORT_FAQS;
  readonly infoIcon:   UiIconSource = { type: 'apolo', icon: InfoIcon,         size: 12 };
  readonly closeIcon:  UiIconSource = { type: 'apolo', icon: XIcon,            size: 14 };
  readonly searchIcon: UiIconSource = { type: 'apolo', icon: SearchIcon,       size: 16 };
  readonly chevronIcon: UiIconSource = { type: 'apolo', icon: chevronDownIcon, size: 16 };
  readonly chevronLeftIcon  = ChevronLeft;
  readonly chevronRightIcon = ChevronRight;
  readonly reelPrevIcon     = ChevronUp;
  readonly reelNextIcon     = ChevronDown;
  readonly closeReelIcon    = X;

  @ViewChild('videoScroller') private videoScroller?: ElementRef<HTMLElement>;

  readonly searchQuery = signal('');
  readonly openFaqIndex = signal<number | null>(0);

  readonly filteredCardTopics = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.topics;
    return this.topics.filter(t => t.title.toLowerCase().includes(q) || t.tag.toLowerCase().includes(q));
  });

  readonly filteredFaqs = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.faqs;
    return this.faqs.filter(f => f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q));
  });

  toggleFaq(index: number): void {
    this.openFaqIndex.update(current => current === index ? null : index);
  }

  isFaqOpen(index: number): boolean {
    return this.openFaqIndex() === index;
  }

  readonly isApolo     = environment.clientName === 'apolo';
  readonly whatsappUrl = `https://wa.me/${WHATSAPP_NUMBERS[environment.clientName] ?? ''}`;

  /** 'home' = Estado A (buscador + cards + FAQ); si no, key del topic abierto (Estado B). */
  readonly activeTab        = signal('home');

  /** Pestañas de Soporte. Admite ?seccion=ticket|chatbot|videos para enlazar directo. */
  readonly sectionTabs: TabOption[] = [
    { value: 'videos',  label: 'Ayuda' },
    { value: 'ticket',  label: 'Abrir ticket' },
    { value: 'chatbot', label: 'Asistente' },
  ];
  readonly section = signal<string>(
    ['videos', 'ticket', 'chatbot'].includes(this.route.snapshot.queryParamMap.get('seccion') ?? '')
      ? this.route.snapshot.queryParamMap.get('seccion')!
      : 'videos',
  );
  readonly selected          = signal<SupportTopic | null>(null);
  readonly currentVideoIndex = signal(0);
  readonly expanded          = signal(false);
  readonly reelOpen          = signal(false);
  private touchStartY?: number;

  // Tarifas activas de Apolo (21-12-2026): se leen de la BD (provider/tariffs), no de un PDF.
  private readonly gasProducts = inject(GasApoloProductService);
  readonly provider     = signal<Provider | null>(null);
  readonly tariffsError = signal(false);
  readonly gasMargins   = signal<Record<number, number>>({});
  readonly tariffCode   = signal('');
  readonly downloading  = signal<'' | 'pdf' | 'excel'>('');

  /** Tarifas de acceso del tema abierto con solo sus productos activos. */
  readonly tariffGroups = computed(() => {
    const kind = this.selected()?.tariffs;
    const prov = this.provider();
    if (!kind || !prov) return [] as { code: string; tariff: Tariff; products: Product[] }[];
    return prov.tariffs
      .filter(t => (kind === 'gas') === /^GAS|^RL/i.test(t.code))
      .map(t => ({ code: t.code, tariff: t, products: t.products.filter(p => p.isAvailable) }))
      .filter(g => g.products.length > 0);
  });
  readonly activeGroup = computed(() => {
    const gs = this.tariffGroups();
    return gs.find(g => g.code === this.tariffCode()) ?? gs[0] ?? null;
  });
  readonly shownProducts = computed(() => this.activeGroup()?.products ?? []);
  readonly periodList = computed(() => {
    const g = this.activeGroup();
    const n = Math.max(0, ...(g?.products.map(p => p.periods.length) ?? [0]));
    return Array.from({ length: n }, (_, i) => 'P' + (i + 1));
  });
  readonly boePowers = computed(() => {
    const per = this.activeGroup()?.tariff.boePowers?.[0]?.periods ?? [];
    return [...per].sort((a, b) => a.period.localeCompare(b.period));
  });
  readonly activeCount = computed(() => this.tariffGroups().reduce((n, g) => n + g.products.length, 0));
  readonly productNames = computed(() => new Set(this.tariffGroups().flatMap(g => g.products.map(p => p.name))).size);

  energy(p: Product, per: string): number | null { return p.periods.find(x => x.period === per)?.value ?? null; }
  hasOwnPower(p: Product): boolean { return (p.powerPeriods ?? []).some(x => x.value > 0); }
  power(p: Product, per: string): number | null { return p.powerPeriods?.find(x => x.period === per)?.value ?? null; }
  fmt(v: number | null, d = 6): string { return v === null ? '—' : v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  ownPowerText(p: Product): string { return (p.powerPeriods ?? []).filter(x => x.value > 0).map(x => `${x.period} ${this.fmt(x.value)}`).join(' · '); }
  shownCount(t: string): number { return this.activeGroup()?.products.filter(p => (p.type as string) === t).length ?? 0; }
  /** Productos de la tarifa elegida, separados en Fijo, Indexado y Mixto. */
  readonly typeGroups = computed(() => {
    const ps = this.activeGroup()?.products ?? [];
    return [
      { type: 'Fixed',   label: 'Fijo',     hint: 'El precio de la energía no cambia durante el contrato.' },
      { type: 'Indexed', label: 'Indexado', hint: 'El precio sigue al mercado mayorista (OMIE) cada hora.' },
      { type: 'Mixed',   label: 'Mixto',    hint: 'Una parte a precio fijo y otra indexada al mercado.' },
    ].map(g => ({ ...g, products: ps.filter(p => (p.type as string) === g.type) }));
  });
  gasMargin(p: Product): string {
    const m = this.gasMargins()[p.id] ?? (p as Product & { margin?: number }).margin;
    return m ? this.fmt(m, 2) + ' €/MWh' : '—';
  }
  typeLabel(t: string): string { return t === 'Indexed' ? 'Indexado' : t === 'Fixed' ? 'Fijo' : t === 'Mixed' ? 'Mixto' : t; }
  fees(p: Product): string {
    const e = p.supportsFeeEnergia, w = p.supportsFeePotencia;
    return e && w ? 'Energía y potencia' : e ? 'Energía' : w ? 'Potencia' : 'Sin fee';
  }

  private loadTariffs(): void {
    if (this.provider()) return;
    this.tariffsError.set(false);
    this.providerService.getByUser().subscribe({
      next: p => this.provider.set(p),
      error: () => this.tariffsError.set(true),
    });
    this.gasProducts.list().subscribe({
      next: list => this.gasMargins.set(Object.fromEntries(list.map(g => [g.productId, g.marginEurPerMwh]))),
      error: () => {},
    });
  }

  download(kind: 'pdf' | 'excel'): void {
    if (this.downloading()) return;
    this.downloading.set(kind);
    const req = kind === 'pdf' ? this.providerService.downloadTariffPdf(TARIFF_PROVIDER_ID) : this.providerService.downloadExcel(TARIFF_PROVIDER_ID);
    req.subscribe({
      next: blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = kind === 'pdf' ? 'tarifas-luz-apolo.pdf' : 'tarifas-luz-apolo.xlsx'; a.click();
        URL.revokeObjectURL(url); this.downloading.set('');
      },
      error: () => this.downloading.set(''),
    });
  }

  readonly totalVideos = computed(() => this.selected()?.videos?.length ?? 0);

  readonly currentVideo = computed(() => {
    const topic = this.selected();
    if (!topic?.videos) return null;
    return topic.videos[this.currentVideoIndex()] ?? null;
  });

  safeUrl(url: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  hasVideo(url: string): boolean { return !!(url.split('/').pop()?.split('?')[0]); }
  topicIcon(key: string): string {
    return ({
      crm: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
      luz: 'M13 2 4 14h7l-1 8 9-12h-7l1-8z',
      gas: 'M12 22c4 0 7-2.8 7-6.8 0-3.6-2.4-6.2-4.4-8.2-.4 2.2-1.6 3.6-2.9 4.2C11.8 7.6 10.5 4.6 8.4 2 8.6 6 5 8.9 5 15.2 5 19.2 8 22 12 22z',
      comparador: 'M7 4v16M17 4v16M3 8l4-4 4 4M13 16l4 4 4-4',
    } as Record<string, string>)[key] ?? 'M12 3v18M3 12h18';
  }

  thumbnail(url: string): string {
    return youtubeThumbnail(url);
  }

  selectTopic(topic: SupportTopic): void {
    this.activeTab.set(topic.key);
    this.selected.set(topic);
    this.currentVideoIndex.set(0);
    this.expanded.set(false);
    if (topic.tariffs) this.loadTariffs();
    const main = document.querySelector('main');
    if (main) main.scrollTo({ top: 0, behavior: 'smooth' });
  }

  goHome(): void {
    this.activeTab.set('home');
    this.selected.set(null);
    this.currentVideoIndex.set(0);
    this.expanded.set(false);
  }

  toggleExpand(): void {
    this.expanded.update(v => !v);
  }

  isActiveTab(key: string): boolean {
    return this.activeTab() === key;
  }

  scrollVideos(direction: number): void {
    this.videoScroller?.nativeElement.scrollBy({ left: direction * 320, behavior: 'smooth' });
  }

  openReel(index: number): void {
    this.currentVideoIndex.set(index);
    this.reelOpen.set(true);
  }

  closeReel(): void {
    this.reelOpen.set(false);
  }

  nextReel(): void {
    const total = this.totalVideos();
    if (total === 0) return;
    this.currentVideoIndex.update(i => (i + 1) % total);
  }

  prevReel(): void {
    const total = this.totalVideos();
    if (total === 0) return;
    this.currentVideoIndex.update(i => (i - 1 + total) % total);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.reelOpen()) this.closeReel();
  }

  onReelTouchStart(event: TouchEvent): void {
    this.touchStartY = event.touches[0]?.clientY;
  }

  onReelTouchEnd(event: TouchEvent): void {
    if (this.touchStartY === undefined) return;
    const deltaY = event.changedTouches[0]?.clientY - this.touchStartY;
    this.touchStartY = undefined;
    if (Math.abs(deltaY) < 50) return;
    if (deltaY < 0) this.nextReel(); else this.prevReel();
  }

}
