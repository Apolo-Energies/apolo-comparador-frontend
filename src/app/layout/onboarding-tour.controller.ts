import { OnboardingTourService } from '../shared/components/onboarding-tour/onboarding-tour.service';
import { RefreshTokenService } from '../core/services/refresh-token.service';
import { buildOnboardingTourSteps, tourSeenKey } from './onboarding-tour-steps';

export interface OnboardingTourControllerDeps {
  tour: OnboardingTourService;
  refreshTokenService: RefreshTokenService;
  /** La marca tiene «Alta rápida» en la barra superior (el tour la señala). */
  hasQuickAction: () => boolean;
  /** Master viendo el portal como un colaborador: el tour es del colaborador, no del Master. */
  inViewAs: () => boolean;
}

const AUTO_START_DELAY_MS = 800;

/** Dispara el tour guiado: automático la primera vez, manual desde el menú de usuario (layout.startTour). */
export class OnboardingTourController {
  constructor(private readonly deps: OnboardingTourControllerDeps) {}

  maybeAutoStart(): void {
    if (this.deps.inViewAs()) return;
    const userId = this.deps.refreshTokenService.getUserIdFromToken();
    if (!userId || localStorage.getItem(tourSeenKey(userId))) return;
    localStorage.setItem(tourSeenKey(userId), '1');
    setTimeout(() => this.start(), AUTO_START_DELAY_MS);
  }

  start(): void {
    this.deps.tour.start(buildOnboardingTourSteps({
      hasQuickAction: this.deps.hasQuickAction(),
    }));
  }
}
