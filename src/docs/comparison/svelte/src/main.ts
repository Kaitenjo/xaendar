import { mount } from 'svelte';
import '../../shared/base.css';
import '../../shared/button.css';
import '../../shared/field.css';
import '../../shared/page.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('root')! });
