// @vitest-environment jsdom
import {afterEach,expect,test,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter,useLocation} from 'react-router-dom';
import {ApiError,peso,queryString} from '../src/api/erd';
import {afterSignIn} from '../src/auth-navigation';
import {ErrorMessage,Pagination} from '../src/components/erd-ui';
import {AppRoutes} from '../src/app-routes';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
test('API validation feedback is announced and can be retried',()=>{
  const retry=vi.fn();render(<ErrorMessage error={new ApiError(422,'VALIDATION','Check the supplied fields',[{field:'address.postalCode',message:'Invalid postal code'}])} retry={retry}/>);
  expect(screen.getByRole('alert').textContent).toContain('address.postalCode: Invalid postal code');
  fireEvent.click(screen.getByRole('button',{name:'Try again'}));expect(retry).toHaveBeenCalledOnce();
});
test('pagination disables unavailable pages and requests the following page',()=>{
  const setPage=vi.fn();render(<Pagination meta={{page:1,limit:20,total:21}} page={1} setPage={setPage}/>);
  expect((screen.getByRole('button',{name:'Previous'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Next'}));expect(setPage).toHaveBeenCalledWith(2);
});
test('formats integer centavos and encodes filter parameters',()=>{
  expect(peso(95000)).toMatch(/950\.00/);expect(queryString({search:'Tea & mug',page:2,categoryId:''})).toBe('?search=Tea+%26+mug&page=2');
});
test('a customer denied access can switch accounts and return to the same admin page',async()=>{
  const customer={user:{id:'customer',email:'buyer@example.test',name:'Buyer',role:'CUSTOMER',active:true},csrfToken:'customer-token'};
  const admin={user:{id:'admin',email:'admin@example.test',name:'Admin',role:'ADMIN',active:true},csrfToken:'admin-token'};
  let current:typeof customer|null=customer;
  const requests=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    const {pathname}=new URL(String(input),'http://localhost');
    if(pathname.endsWith('/auth/me'))return current?Response.json({data:current}):Response.json({error:{message:'Sign in'}},{status:401});
    if(pathname.endsWith('/auth/logout')){
      expect(new Headers(init?.headers).get('X-CSRF-Token')).toBe(customer.csrfToken);
      current=null;return Response.json({data:null});
    }
    if(pathname.endsWith('/auth/login')){
      expect(init?.body).toContain(admin.user.email);current=admin;return Response.json({data:current});
    }
    if(pathname.endsWith('/auth/providers'))return Response.json({data:{google:false,passwordRecovery:false}});
    if(pathname.endsWith('/notifications'))return Response.json({data:{unread:0,items:[]}});
    if(pathname.endsWith('/admin/cod-coverage'))return Response.json({data:{zones:[],requireCodCoverage:false,fallbackFee:5000}});
    return Response.json({error:{message:'Not found'}},{status:404});
  });
  vi.stubGlobal('fetch',requests);
  function Location(){const loc=useLocation();return <output data-testid="route">{loc.pathname+loc.search}</output>;}
  const queryClient=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/admin/cod-coverage?source=shortcut']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Location/><AppRoutes/></MemoryRouter></QueryClientProvider>);
  await screen.findByRole('heading',{name:'Access forbidden'});
  expect(screen.getByText('Staff, Admin or Super Admin').textContent).toBe('Staff, Admin or Super Admin');
  expect(screen.getByText(customer.user.email).textContent).toBe(customer.user.email);
  expect(requests.mock.calls.some(([input])=>String(input).includes('/admin/cod-coverage'))).toBe(false);
  fireEvent.click(screen.getByRole('button',{name:'Switch account'}));
  await screen.findByRole('heading',{name:/^Sign in$/});
  fireEvent.change(screen.getByLabelText('Email',{exact:true}),{target:{value:admin.user.email}});
  fireEvent.change(screen.getByLabelText('Store password',{exact:true}),{target:{value:'example-password'}});
  fireEvent.click(screen.getByRole('button',{name:/^Sign in$/}));
  await screen.findByRole('heading',{name:'COD delivery coverage'},{timeout:4000});
  expect(screen.getByTestId('route').textContent).toBe('/admin/cod-coverage?source=shortcut');
});
test('sign-in ignores destinations outside the app and avoids redirect loops',()=>{
  for(const returnTo of ['https://example.test','//example.test','/\\example.test','/login?again=true'])expect(afterSignIn('SELLER',{returnTo})).toBe('/seller');
  expect(afterSignIn('ADMIN',{returnTo:'/admin/cod-remittances?page=2#statement'})).toBe('/admin/cod-remittances?page=2#statement');
  expect(afterSignIn('CUSTOMER',{returnTo:'/seller/products'})).toBe('/dashboard');
});
