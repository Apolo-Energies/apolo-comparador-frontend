import { ActivatedRoute } from '@angular/router';
import { SupportTicketFormComponent } from './components/support-ticket-form/support-ticket-form';
import { SupportTariffsComponent } from './components/support-tariffs/support-tariffs';
import { SupportAssistantComponent } from './components/support-assistant/support-assistant';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { environment } from '../../../../../environments/environment';
import { ProviderService } from '../../../../core/services/provider.service';
import { BrandLoaderComponent } from '../../../../shared/components/brand-loader/brand-loader.component';
import { SupportTopic, SUPPORT_TOPICS, SUPPORT_FAQS, WHATSAPP_NUMBERS, TARIFF_PROVIDER_ID, youtubeThumbnail, hasVideoId, topicIconPath } from './support-page.helpers';
import { TariffPreviewController } from './tariff-preview.controller';
import { ApoloIcons, InfoIcon, UiIconSource } from '@apolo-energies/icons';
import { TablistDirective } from '../../../../shared/ui/tablist/tablist';

type Section = 'videos' | 'ticket' | 'chatbot';
const SECTIONS: readonly Section[] = ['videos', 'ticket', 'chatbot'];

@Component({
  selector: 'app-support-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './support-page.html',
  styleUrl: './support-page.css',
  imports: [SupportTicketFormComponent, SupportTariffsComponent, SupportAssistantComponent, BrandLoaderComponent, ApoloIcons, TablistDirective],
})
export class SupportPageComponent {
  private sanitizer       = inject(DomSanitizer);
  private route           = inject(ActivatedRoute);
  private providerService = inject(ProviderService);

  readonly topics = SUPPORT_TOPICS;
  readonly faqs   = SUPPORT_FAQS;

  readonly searchQuery  = signal('');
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
  readonly infoIcon: UiIconSource = { type: 'apolo', icon: InfoIcon, size: 12 };
  readonly whatsappUrl = `https://wa.me/${WHATSAPP_NUMBERS[environment.clientName] ?? ''}`;

  /** 'home' = portada de Ayuda (buscador, temas y preguntas); si no, key del tema abierto. */
  readonly activeTab = signal('home');

  /** Pestañas de Soporte. Admite ?seccion=ticket|chatbot|videos para enlazar directo. */
  readonly sectionTabs: { value: Section; label: string }[] = [
    { value: 'videos',  label: 'Ayuda' },
    { value: 'ticket',  label: 'Abrir ticket' },
    { value: 'chatbot', label: 'Asistente' },
  ];
  readonly section = signal<Section>(this.initialSection());

  readonly selected          = signal<SupportTopic | null>(null);
  readonly currentVideoIndex = signal(0);
  readonly reelOpen          = signal(false);
  private touchStartY?: number;

  private readonly reelDlg    = viewChild<ElementRef<HTMLDialogElement>>('reelDlg');
  private readonly previewDlg = viewChild<ElementRef<HTMLDialogElement>>('previewDlg');

  // Vista previa del tarifario de luz en PDF (estado y blobs en el controlador).
  private readonly tariffPreview = new TariffPreviewController({
    providerService: this.providerService,
    sanitizer:       this.sanitizer,
  });
  readonly previewLoading = this.tariffPreview.previewLoading;
  readonly previewError   = this.tariffPreview.previewError;
  readonly pdfUrl         = this.tariffPreview.pdfUrl;
  /** Vista previa a pantalla completa o en ventana. */
  readonly expanded = signal(false);

  readonly totalVideos = computed(() => this.selected()?.videos?.length ?? 0);

  readonly currentVideo = computed(() => {
    const topic = this.selected();
    if (!topic?.videos) return null;
    return topic.videos[this.currentVideoIndex()] ?? null;
  });

  private initialSection(): Section {
    const q = this.route.snapshot.queryParamMap.get('seccion') as Section | null;
    return q && SECTIONS.includes(q) ? q : 'videos';
  }

  showSection(s: Section): void {
    this.section.set(s);
  }

  safeUrl(url: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  thumbnail(url: string): string { return youtubeThumbnail(url); }
  hasVideo(url: string): boolean { return hasVideoId(url); }
  topicIcon(key: string): string { return topicIconPath(key); }

  topicMeta(topic: SupportTopic): string {
    if (topic.tariffs) return 'Precios y productos activos';
    const n = topic.videos?.length ?? 0;
    return `${n} ${n === 1 ? 'vídeo' : 'vídeos'}`;
  }

  selectTopic(topic: SupportTopic): void {
    this.activeTab.set(topic.key);
    this.selected.set(topic);
    this.currentVideoIndex.set(0);
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  goHome(): void {
    this.activeTab.set('home');
    this.selected.set(null);
    this.currentVideoIndex.set(0);
  }

  isActiveTab(key: string): boolean {
    return this.activeTab() === key;
  }

  // ── Vista previa del PDF ──────────────────────────────────────────────
  openPreview(): void {
    this.expanded.set(false);
    this.tariffPreview.revoke();
    this.tariffPreview.clearError();
    this.tariffPreview.load(TARIFF_PROVIDER_ID);
    this.previewDlg()?.nativeElement.showModal();
  }

  closePreview(): void {
    this.previewDlg()?.nativeElement.close();
  }

  /** Al cerrar la ventana (botón, Esc o clic fuera) se libera el PDF. */
  onPreviewClosed(): void {
    this.tariffPreview.revoke();
    this.tariffPreview.clearError();
    this.tariffPreview.clearExcelBlob();
    this.expanded.set(false);
  }

  toggleExpand(): void {
    this.expanded.update(v => !v);
  }

  downloadExcel(): void {
    this.tariffPreview.downloadExcel();
  }

  // ── Vídeos ────────────────────────────────────────────────────────────
  openReel(index: number): void {
    this.currentVideoIndex.set(index);
    this.reelOpen.set(true);
    this.reelDlg()?.nativeElement.showModal();
  }

  closeReel(): void {
    this.reelDlg()?.nativeElement.close();
  }

  /** Se dispara también con Esc: así el iframe se quita y el vídeo deja de sonar. */
  onReelClosed(): void {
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

  onReelKey(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') { event.preventDefault(); this.nextReel(); }
    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') { event.preventDefault(); this.prevReel(); }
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
