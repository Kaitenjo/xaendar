import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication, provideClientHydration, type BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering, RenderMode, withRoutes } from '@angular/ssr';
import { AppComponent } from './app.component';

const routes = [{ path: '**', renderMode: RenderMode.Prerender as const }];

export default (context: BootstrapContext) => bootstrapApplication(AppComponent, {
  providers: [provideZonelessChangeDetection(), provideClientHydration(), provideServerRendering(withRoutes(routes))]
}, context);
