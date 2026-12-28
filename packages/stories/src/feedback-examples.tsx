import { Component, signal } from '@angular/core';
import { BdsBanner, BdsToastRegion, type Toast as AngularToast } from '@teamcode/badgerds-angular';
import { Banner, ToastRegion, type Toast } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

class AngularToastExample {
  readonly toasts = signal<AngularToast[]>([]);
  show(): void { this.toasts.set([{ id: 'saved', message: 'Changes saved', actionLabel: 'Undo' }, { id: 'updated', message: 'Profile updated' }]); }
  remove(id: string): void { this.toasts.update(items => items.filter(item => item.id !== id)); }
}
Component({ selector: 'bds-story-toast', imports: [BdsToastRegion], template: `
  <button type="button" (click)="show()">Show notifications</button>
  <bds-toast-region [toasts]="toasts()" [autoDismiss]="true" (dismissed)="remove($event)" (actionTriggered)="remove($event)" />
` })(AngularToastExample);

class AngularBannerExample { readonly visible = signal(true); }
Component({ selector: 'bds-story-banner', imports: [BdsBanner], template: `
  @if (visible()) { <bds-banner message="Unable to save changes" tone="error" [dismissible]="true" dismissLabel="Dismiss" (dismissed)="visible.set(false)" /> }
  @else { <button type="button" (click)="visible.set(true)">Show banner</button> }
` })(AngularBannerExample);

function ReactToastExample() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const remove = (id: string) => setToasts(items => items.filter(item => item.id !== id));
  return <><button type="button" onClick={() => setToasts([{ id: 'saved', message: 'Changes saved', actionLabel: 'Undo' }, { id: 'updated', message: 'Profile updated' }])}>Show notifications</button>
    <ToastRegion toasts={toasts} autoDismiss onDismiss={remove} onAction={remove} /></>;
}
function ReactBannerExample() {
  const [visible, setVisible] = useState(true);
  return visible ? <Banner message="Unable to save changes" tone="error" dismissible dismissLabel="Dismiss" onDismiss={() => setVisible(false)} />
    : <button type="button" onClick={() => setVisible(true)}>Show banner</button>;
}
export function FeedbackExample({ kind }: Readonly<{ kind: 'toast' | 'banner' }>) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-5)' }}>
    <section><h3>React</h3>{kind === 'toast' ? <ReactToastExample /> : <ReactBannerExample />}</section>
    <section><h3>Angular</h3><AngularComponent component={kind === 'toast' ? AngularToastExample : AngularBannerExample} inputs={{}} /></section>
  </div>;
}
