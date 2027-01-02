# Controlli manuali

Cosa i test automatici non coprono del lavoro su `audit-fixes` (item 1, 2 e 3 della ROADMAP: router, `@xaendar/http`, strumenti di test), da provare a
mano prima del merge. Spunta ogni voce provata; togli il file quando non serve più.

## 1. Idratazione con il trasferimento di `httpRequest()`

Il percorso è coperto a pezzi (spec di http, di `resource()` e di `renderToString`), mai in un browser vero.

- [ ] In un'app con `ssr` (`xd new prova --ssr`), un componente con `httpRequest<User>(() => 'api/users/1', { owner: this })`
      e `@await (user) { … } @loading { … }`, servito da `xd build` e dal `server.ts` generato, con `ssr.origin` in
      `xaendar.json`.
- [ ] Nel sorgente della pagina c'è lo script `data-xd-state` con la chiave `http:GET api/users/1`.
- [ ] Nella scheda Network del browser **nessuna** seconda richiesta a `api/users/1` al caricamento, e niente
      `@loading` che lampeggia sopra l'HTML del server.
- [ ] Cambiando i params (un altro id) la richiesta parte normalmente.
- [ ] Una risorsa con `parse` senza `transfer: true` viene invece richiesta di nuovo dal browser.

## 2. Cookie e sessione con un backend vero

- [ ] Utente loggato (cookie di sessione): la pagina renderizzata dal server mostra i suoi dati, e il sorgente **non**
      contiene il valore (nessuna chiave `http:GET api/me` nello stato): il browser lo richiede da sé.
- [ ] Utente ospite (nessun cookie): il valore è trasferito e il browser non lo richiede.
- [ ] `withServerOrigin('http://localhost:3000')` dietro un proxy: le richieste del server vanno all'indirizzo interno,
      con il cookie; un URL assoluto verso `ssr.origin` riceve il cookie anche lui.
- [ ] `withForwardedCookies(['https://api.<dominio>'])`: il cookie arriva all'API solo per una richiesta con
      `credentials: 'include'`; senza, l'API riceve la richiesta da ospite.
- [ ] Un interceptor che aggiunge `Authorization` solo per l'API: in un'app che tiene il token in `localStorage`,
      la risorsa senza `transfer: false` mostra dopo l'idratazione il valore da ospite (limite documentato); con
      `transfer: false` mostra quello dell'utente.

## 3. Sicurezza dell'origine sul server

- [ ] Build con `xd build` (o `vite build --mode staging`), server avviato, poi:
      ```bash
      curl -H 'Host: 169.254.169.254' http://localhost:3000/pagina-con-una-richiesta
      ```
      Le richieste del server vanno a `ssr.origin`, mai all'host indicato (nei log del backend o con un listener sulla
      porta). Senza `ssr.origin` né `withServerOrigin`, un URL relativo dà l'errore
      `@xaendar/http: the server resolves the relative URL …` e la pagina mostra il ramo `@error`.

## 4. Dev server

- [ ] `xd start` con `ssr`: un URL relativo si risolve sull'origine della richiesta (senza `ssr.origin`).
- [ ] `xd start` in HTTPS (`server.https` in `vite.config.ts`, o `@vitejs/plugin-basic-ssl`), sia in HTTP/2 sia con un
      `server.proxy` (HTTP/1.1): le richieste relative fatte dal server vanno a `https://localhost:<porta>`, non a
      `http://localhost`. Corretto in `toPageRequest` di `@xaendar/common`, provato solo con le spec.
- [ ] Un hot reload di un modulo del server non rompe le risorse (il client è per documento, la root si rifà).

## 5. Pacchetti pubblicati

- [ ] `npm run build:projects`, poi controlla che le dichiarazioni importino solo `@xaendar/*`:
      ```bash
      grep -n "from '\.\./" dist/@xaendar/http/dist/*.d.ts dist/@xaendar/ssr/dist/*.d.ts
      ```
      Nessun risultato atteso (in core c'è solo un commento JSDoc).
- [ ] `npm pack` di `core`, `di`, `http` e installazione in un progetto nuovo con `skipLibCheck: false`: `httpRequest<User>(…)`
      è tipata (`user()`, `user.error()`), nessun "Cannot find module".
- [ ] Il bundle del browser di un'app non contiene il codice del server di http:
      ```bash
      grep -l "xaendar.page\|AbortSignal.any" dist/client/assets/*.js
      ```
      Nessun risultato atteso.

## 6. Editor e plugin

- [ ] Nell'estensione VS Code, in un template: `@if (user())` restringe il tipo di un membro creato da `httpRequest()`,
      e `@await (user)` non dà errori.
- [ ] Il plugin Claude (dopo `npm run release:claude-plugin`, solo se lo decidi): chiedendogli un componente che carica
      dati via HTTP propone `httpRequest()` con `{ owner: this }`, non `fetch` in un effect.

## 7. Sito

- [ ] `npm start`: la pagina Patterns → Async data, esempio `httpRequest()`: idle, poi «Alan Turing —
      alan@example.com» per l'utente 2, poi «The server answered 404» per l'utente 4; lo stesso in italiano.
- [ ] Le pagine API `/en/reference/api/http/…` e `/it/reference/api/http/…` (16 simboli), i link alle guide.
- [ ] Un test del sito è fallito una volta su tre esecuzioni di `npm test --prefix src/docs` senza ripetersi: se ricapita,
      annota quale (sembra instabile, non legato a http).

## 8. Browser diversi

- [ ] Upload con un corpo `ReadableStream` (`body: file.stream()`) in Chrome: parte (serve HTTP/2 lato server). Firefox e
      Safari non supportano i corpi in streaming: lì la richiesta fallisce comunque, da documentare se serve.
- [ ] Safari vero (qui provato solo WebKitGTK): con `loadBuiltInElements(() => import('@ungap/custom-elements'))` in
      `main.ts`, un `<button is="…">` di una pagina renderizzata sul server risponde al click, e tolto da un `@if` esegue
      il suo `onDestroy`.

## 9. Router: passo 9 della roadmap

- [ ] Route tipizzate nell'editor (VS Code, un progetto creato con `xd new --routing`): `router.navigate('/nope')`
      sottolineato con «No route matches "/nope"», `@@routerLink(to="/nope")` segnalato nel template,
      `@@routerLink(to="{ `/users/${id}` }")` accettato; il completamento propone i path della tabella.
- [ ] Una tabella grande (100+ route annidate): nessun rallentamento percepibile dell'editor, nessun errore
      «Type instantiation is excessively deep».
- [ ] `withPreloadCache()` in Chromium e Firefox reali: indietro/avanti riusa i valori (nessuna richiesta di rete),
      un ricaricamento della pagina e un `navigate(…, { replace: true })` li caricano di nuovo
      (`NavigationHistoryEntry.id` nuovo con replace, uguale con reload: verificalo nella console con
      `navigation.currentEntry.id`).
- [ ] `withKeepAlive()` e `keepAlive` di `@@componentOutlet` in Firefox e Safari reali: tornando, la pagina ha campi,
      schede e scroll interno di prima, senza salti visibili (provato in Chromium, anche con SSR).
- [ ] `withRouteProviders()` in un'app vera: un servizio di una route `admin` senza componente condiviso tra `users` e
      `settings`, eliminato (`[Symbol.dispose]`) uscendo da `admin`, anche con `withViewTransitions()`; l'`onDestroy`
      della pagina lasciata lo legge ancora.
- [ ] Una pagina renderizzata sul server con un servizio di route: dopo l'idratazione la pagina legge il servizio del
      browser (nuovo), e il server non tiene istanze tra due richieste.
- [ ] Il `server.ts` generato da `xd build` dopo `xd prerender`: una pagina prerenderizzata servita dal file (header
      dello stato e `Content-Type` giusti), una non prerenderizzata renderizzata al volo.

## 10. Strumenti di test: item 3 della roadmap

- [ ] Browser mode in un progetto creato con `xd new` e i pacchetti del branch (`npm pack`): il blocco `test.browser`
      della guida in `vite.config.ts`, poi `xd test` passa al primo avvio, a freddo e a caldo, senza il ricaricamento
      «optimized dependencies changed»; gli screenshot finiscono in `.vitest/attachments` (non in `src/.vitest`);
      la coverage v8 funziona; prova anche le istanze Firefox e WebKit. Watch mode e HMR non sono mai stati provati.
- [ ] Una spec con `userEvent.tab()` di `vitest/browser` e una con `tab()` di `@xaendar/core/testing` danno la stessa
      sequenza di focus su un dialog con `@@focusTrap`.
- [ ] Playwright end to end: `webServer: 'npm start'` con `BROWSER=none`, i locator entrano negli shadow root; con
      `ssr`, contro `xd preview` o `server.ts`, una pagina idrata senza l'avviso `Xaendar: the server rendered` nella
      console (`page.on('console')`).
- [ ] Entry secondarie delle librerie: dopo `npm run build:projects`, `dist/@xaendar/directives/package.json` e
      `forms/package.json` hanno `./testing` con `types`/`default`, assente da `sideEffects`; in un progetto nuovo
      `import { rovingFocusHarness } from '@xaendar/directives/testing'` passa il type-check con
      `skipLibCheck: false`; il modulo di test condivide la classe `RovingFocusDirective` dell'entry principale
      (`getDirective` la trova, `instanceof` regge).
- [ ] Bundle di un'applicazione: dopo `xd build` nessun simbolo di test (`installFakeElementInternals`, `press`,
      `rovingFocusHarness`) nel bundle del browser di un'app che non importa le entry di test.
- [ ] Spec SSR in un progetto creato con `xd new --ssr`: una spec `// @vitest-environment node` con `renderFixture`
      passa sotto `xd test`; una spec happy-dom con `hydrateFixture` passa, e fallisce se il template differisce
      apposta (un `@if` su `typeof window`); `destroyFixtures` lascia `document.body` vuoto e nessuno script
      `data-xd-state`. Un componente che inietta un servizio: il servizio del server non arriva all'idratazione.
- [ ] Internals finti contro veri: la stessa spec di un form, in happy-dom con `installFakeElementInternals` e in
      Chromium in browser mode con gli internals veri, dà gli stessi `errorNames()`, `states()` e lo stesso reset.
- [ ] Sito: con `npm start` la pagina Testing compare negli strumenti dopo Build, in inglese e in italiano; la ricerca
      di «vitest» e «harness» la trova; i blocchi di codice e il pager precedente/successivo sono giusti; il
      prerender include `/en/tools/testing` e `/it/tools/testing`.
- [ ] Dopo un aggiornamento di happy-dom: i due bug aggirati (`connectedCallback` chiamato due volte su un elemento
      renderizzato, `activeElement` che lancia per un host focalizzato dentro un altro shadow root) sono ancora lì? Se
      sono corretti, le guardie si possono togliere; le spec di `@xaendar/ssr/testing` restano verdi.

## 11. Transizioni: item 10 della roadmap

- [ ] Safari e Firefox (qui provato solo Chromium): nella pagina Animations, un colore della tavolozza cresce fino al
      dettaglio e torna al suo posto, invece di sfumare; con due clic veloci non resta niente di bloccato. La regola del
      documento (`::part(…)` con `var()` in `view-transition-name`) è la parte da guardare.
- [ ] Safari e Firefox: nella lista della stessa pagina, «Move the last to the top» fa scorrere le righe; premuto più
      volte di seguito, ripartono da dove si trovano. In un browser senza `moveBefore` una riga che contiene componenti
      li ricrea quando si sposta, come prima.
- [ ] Con il movimento ridotto del sistema attivo, righe e tavolozza cambiano subito, senza animazione.

## 12. Liste lunghe e dialoghi: item 11 della roadmap

- [ ] Safari e Firefox (qui provato solo Chromium): nella pagina Long lists, scorrendo in fretta e con la barra non restano
      vuoti e le righe non saltano, anche nel registro con altezze diverse risalendo piano; «Go to» porta alla riga
      giusta; il registro si apre sull'ultimo messaggio.
- [ ] iPhone e iPad: nel registro, risalendo con lo scorrimento per inerzia, le righe misurate non interrompono
      l'inerzia né saltano (la correzione avviene con `scrollBy` durante lo scorrimento).
- [ ] VoiceOver o NVDA: la lista annuncia la posizione di una riga sul totale (`aria-posinset`, `aria-setsize`).
- [ ] Safari e Firefox: nella pagina Portals and overlays, il menu si apre sotto il suo bottone, e sopra quando sotto non
      c'è posto; il dialogo di conferma si chiude con Esc e, dove `closedby` è supportato, con un click fuori, e il focus
      torna al bottone.

## 13. Offline e installabile: item 18 della roadmap

Serve un progetto con `xd add pwa`, le due icone e il pulsante di aggiornamento, su un indirizzo HTTPS.

- [ ] Android, Chrome: il menu propone di installare l'app; installata, ha la sua icona e si apre senza la barra degli
      indirizzi; in modalità aereo si apre, anche su una pagina mai visitata.
- [ ] iPhone, Safari: Condividi, Aggiungi alla schermata Home; l'app installata si apre in modalità aereo.
- [ ] Safari e Firefox su computer (qui provato solo Chromium): offline funziona; rilasciata una nuova versione con una
      scheda aperta, compare l'avviso e «Aggiorna» ricarica la pagina con la versione nuova al primo clic.
- [ ] iPhone e Mac, Safari: un `.mp3` e un `.mp4` indicati in `include` si riproducono in modalità aereo, anche spostandosi avanti
      (qui provati audio e video in Chromium e Firefox, e l'audio in WebKitGTK, che non chiede i file a pezzi).
- [ ] App installata lasciata aperta sul telefono, poi una nuova versione: l'avviso compare entro un'ora, o riaprendola.
