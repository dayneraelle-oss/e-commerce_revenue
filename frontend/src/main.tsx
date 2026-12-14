import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AppRoutes} from './app-routes';

const root=document.getElementById('root');
if(root){const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:10_000}}});createRoot(root).render(<StrictMode><QueryClientProvider client={client}><BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}><AppRoutes/></BrowserRouter></QueryClientProvider></StrictMode>);}
