import '@fontsource/fira-sans/400.css';
import '@fontsource/fira-sans/600.css';
import '@fontsource/fira-sans/700.css';
import '@fontsource/fira-code/400.css';
import './app.css';
import { mount } from 'svelte';
import DiffuseFieldsPage from './DiffuseFieldsPage.svelte';

mount(DiffuseFieldsPage, { target: document.getElementById('app')! });
