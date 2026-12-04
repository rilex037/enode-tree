import { createApp } from 'vue';
import { createPinia } from 'pinia';
import TreeEditorApp from '@/components/TreeEditorApp.vue';
import '@/styles/main.css';

createApp(TreeEditorApp).use(createPinia()).mount('#root');
