import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import '../app/theme.css';
import { mount } from 'svelte';
import DiffuseFieldsPage from './DiffuseFieldsPage.svelte';

mount(DiffuseFieldsPage, { target: document.getElementById('app')! });
