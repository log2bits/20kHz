// A dev-only page with one big example of every UI piece and its edge cases. It isn't in the build's inputs.
import '../app.css';
import { mount } from 'svelte';
import GalleryPage from './GalleryPage.svelte';

mount(GalleryPage, { target: document.getElementById('app')! });
