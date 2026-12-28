import { renderToString } from '@vue/server-renderer';
import { createSSRApp } from 'vue';
import App from './App.vue';

/** Renders the application to HTML, as the server of an application does. */
export const render = () => renderToString(createSSRApp(App));
