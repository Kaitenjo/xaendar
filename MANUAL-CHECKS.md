# Controlli manuali

Cosa i test automatici non coprono del lavoro su `audit-fixes` (item 2 della ROADMAP, `@xaendar/http`), da provare a
mano prima del merge. Spunta ogni voce provata; togli il file quando non serve più.

## 1. Idratazione con il trasferimento di `httpResource`

Il percorso è coperto a pezzi (spec di http, di `resource()` e di `renderToString`), mai in un browser vero.

- [ ] In un'app con `ssr` (`xd new prova --ssr`), un componente con `httpResource<User>(() => 'api/users/1', { owner: this })`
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
      curl -H 'Host: 169.254.169.254' http://localhost:3000/pagina-con-httpResource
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
- [ ] `npm pack` di `core`, `di`, `http` e installazione in un progetto nuovo con `skipLibCheck: false`: `httpResource<User>(…)`
      è tipata (`user()`, `user.error()`), nessun "Cannot find module".
- [ ] Il bundle del browser di un'app non contiene il codice del server di http:
      ```bash
      grep -l "xaendar.page\|AbortSignal.any" dist/client/assets/*.js
      ```
      Nessun risultato atteso.

## 6. Editor e plugin

- [ ] Nell'estensione VS Code, in un template: `@if (user())` restringe il tipo di un membro creato da `httpResource`,
      e `@await (user)` non dà errori.
- [ ] Il plugin Claude (dopo `npm run release:claude-plugin`, solo se lo decidi): chiedendogli un componente che carica
      dati via HTTP propone `httpResource` con `{ owner: this }`, non `fetch` in un effect.

## 7. Sito

- [ ] `npm start`: la pagina Patterns → Async data, esempio `httpResource`: idle, poi «Alan Turing —
      alan@example.com» per l'utente 2, poi «The server answered 404» per l'utente 4; lo stesso in italiano.
- [ ] Le pagine API `/en/reference/api/http/…` e `/it/reference/api/http/…` (16 simboli), i link alle guide.
- [ ] Un test del sito è fallito una volta su tre esecuzioni di `npm test --prefix src/docs` senza ripetersi: se ricapita,
      annota quale (sembra instabile, non legato a http).

## 8. Browser diversi

- [ ] Upload con un corpo `ReadableStream` (`body: file.stream()`) in Chrome: parte (serve HTTP/2 lato server). Firefox e
      Safari non supportano i corpi in streaming: lì la richiesta fallisce comunque, da documentare se serve.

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
- [ ] `withRouteProviders()` in un'app vera: un servizio di una route `admin` senza componente condiviso tra `users` e
      `settings`, eliminato (`[Symbol.dispose]`) uscendo da `admin`, anche con `withViewTransitions()`; l'`onDestroy`
      della pagina lasciata lo legge ancora.
- [ ] Una pagina renderizzata sul server con un servizio di route: dopo l'idratazione la pagina legge il servizio del
      browser (nuovo), e il server non tiene istanze tra due richieste.
- [ ] Il `server.ts` generato da `xd build` dopo `xd prerender`: una pagina prerenderizzata servita dal file (header
      dello stato e `Content-Type` giusti), una non prerenderizzata renderizzata al volo.
