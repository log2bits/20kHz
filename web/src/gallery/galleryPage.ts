// A dev-only page of UI variants to pick from. It isn't in the build's inputs.
import '../app.css';
import { mount } from 'svelte';
import GalleryPage from './GalleryPage.svelte';

mount(GalleryPage, { target: document.getElementById('app')! });
