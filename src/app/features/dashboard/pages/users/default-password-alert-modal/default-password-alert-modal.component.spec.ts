import { TestBed } from '@angular/core/testing';
import { AlertService } from '@apolo-energies/ui';
import { of, Subject, throwError } from 'rxjs';
import { UserService } from '../../../../../core/services/user.service';
import { DefaultPasswordAlertModalComponent } from './default-password-alert-modal.component';

describe('DefaultPasswordAlertModalComponent', () => {
  let counts = 0;
  let sends = 0;
  let count$: () => any;
  let send$: () => any;

  function create(open = true) {
    TestBed.configureTestingModule({
      imports: [DefaultPasswordAlertModalComponent],
      providers: [
        { provide: AlertService, useValue: { show: () => {} } },
        { provide: UserService, useValue: {
          countDefaultPasswords:  () => { counts++; return count$(); },
          notifyDefaultPasswords: () => { sends++; return send$(); },
        } },
      ],
    });
    TestBed.overrideComponent(DefaultPasswordAlertModalComponent, { set: { imports: [], template: '' } });
    const fixture = TestBed.createComponent(DefaultPasswordAlertModalComponent);
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    counts = sends = 0;
    count$ = () => of({ total: 3 });
    send$ = () => of(undefined);
  });

  it('cerrado no consulta nada', () => {
    create(false);
    expect(counts).toBe(0);
  });

  it('al abrir cuenta, pero no envía', () => {
    const cmp = create();
    expect(cmp.total()).toBe(3);
    expect(sends).toBe(0);
  });

  it('no envía si no hay usuarios o falló el recuento', () => {
    count$ = () => throwError(() => new Error('500'));
    const cmp = create();
    expect(cmp.countError()).toBe(true);
    cmp.onSend();
    cmp.total.set(0);
    cmp.onSend();
    expect(sends).toBe(0);
  });

  it('doble clic envía una sola vez y cierra al terminar', () => {
    const pending = new Subject<void>();
    send$ = () => pending;
    const cmp = create();
    let closed = 0;
    cmp.closed.subscribe(() => closed++);
    cmp.onSend();
    cmp.onSend();
    expect(sends).toBe(1);
    expect(closed).toBe(0);
    pending.next();
    expect(closed).toBe(1);
  });
});
