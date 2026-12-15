// @vitest-environment jsdom
import {afterEach,expect,test,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {MemoryRouter,Route,Routes,useLocation} from 'react-router-dom';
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
test('Discover shows shoppable media and links to the seller’s filtered storefront',async()=>{
  const seller={id:'seller-id',name:'Canvas Studio'};
  const bag={id:'bag',name:'Canvas Bag',sku:'BAG',price:62000,stock:4,imageUrl:'https://example.test/bag.webp',videoUrl:'https://example.test/demo.mp4',seller};
  const mug={id:'mug',name:'Store Mug',sku:'MUG',price:20000,stock:1,imageUrl:null,videoUrl:null,seller:null};
  const requests=vi.fn((input:RequestInfo|URL)=>{
    const url=new URL(String(input),'http://localhost');
    if(url.pathname.endsWith('/auth/session'))return Response.json({data:null});
    if(url.pathname.endsWith('/products')){
      const data=url.searchParams.get('sellerId')===seller.id?[bag]:[bag,mug];
      return Response.json({data,meta:{page:1,limit:8,total:data.length}});
    }
    return Response.json({error:{message:'Not found'}},{status:404});
  });
  vi.stubGlobal('fetch',requests);
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/discover']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><AppRoutes/></MemoryRouter></QueryClientProvider>);
  const video=await screen.findByLabelText('Product video: Canvas Bag');
  expect(video.getAttribute('src')).toBe(bag.videoUrl);
  expect(screen.getByText('ShopEase',{selector:'strong'}).parentElement?.textContent).toBe('Sold by ShopEase');
  expect((await screen.findAllByRole('link',{name:'Sign in to order'})).length).toBe(2);
  fireEvent.error(video);
  expect(screen.getByRole('img',{name:bag.name}).getAttribute('src')).toBe(bag.imageUrl);
  fireEvent.click(screen.getByRole('link',{name:seller.name}));
  await screen.findByRole('heading',{name:'Canvas Studio storefront'});
  expect(screen.queryByText(mug.name)).toBeNull();
  expect(requests.mock.calls.some(([input])=>String(input).includes('sellerId=seller-id'))).toBe(true);
});
test('customer menu opens Vouchers and carries the selected offer to checkout',async()=>{
  await import('../src/pages/shop-dashboard');
  const seller={id:'canvas-studio',name:'Canvas Studio'};
  const product={id:'bag',name:'Canvas Bag',sku:'BAG',price:62000,stock:4,imageUrl:null,seller};
  const voucher={id:'offer',code:'CANVAS25',type:'PERCENT',value:25,expiry:'2099-01-01T00:00:00Z',seller};
  const data:Record<string,unknown>={'auth/session':{user:{id:'buyer',name:'Buyer',role:'CUSTOMER'},csrfToken:'token'},cart:{items:[{id:'line',product,quantity:1}],subtotal:62000,shipping:5000},categories:[],highlights:[product],products:[product],'saved-products':[],addresses:[],notifications:{unread:0,items:[]},vouchers:[voucher]};
  vi.stubGlobal('fetch',(input:RequestInfo|URL)=>{const key=new URL(String(input),'http://localhost').pathname.split('/api/v1/').pop()??'';return Response.json({data:data[key]});});
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/dashboard']} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><AppRoutes/></MemoryRouter></QueryClientProvider>);
  await screen.findByRole('heading',{name:'Shop Smarter with ShopEase'},{timeout:4000});
  expect(screen.queryByRole('heading',{name:'Spending Overview'})).toBeNull();
  const menu=within(screen.getByRole('navigation',{name:'Workspace navigation'}));
  fireEvent.click(menu.getByRole('link',{name:'Vouchers'}));
  expect(await screen.findByRole('heading',{name:'25% off'})).toBeTruthy();
  expect(screen.queryByRole('heading',{name:'Page not found'})).toBeNull();
  fireEvent.click(screen.getByRole('link',{name:'Use at checkout'}));
  const code=await screen.findByLabelText<HTMLInputElement>('Discount code (optional)');
  expect(code.value).toBe('CANVAS25');
  expect(screen.getByRole('link',{name:seller.name}).getAttribute('href')).toBe(`/shops/${seller.id}`);
},15000);
test('refreshing an order shows shipment details and later delivery exceptions',async()=>{
  const {OrderDetails}=await import('../src/pages/store');
  const id='test-order';
  const order={id,status:'PROCESSING',deliveryIssue:null as string|null,carrier:null as string|null,trackingNumber:null as string|null,
    createdAt:'2026-12-15T09:00:00Z',address:{recipient:'Buyer',street:'Main Street',city:'Manila',province:'Metro Manila',postalCode:'1000'},
    items:[],payments:[],subtotal:62000,shipping:5000,tax:0,discount:0,total:67000};
  vi.stubGlobal('fetch',(input:RequestInfo|URL)=>new URL(String(input),'http://localhost').pathname.endsWith(`/orders/${id}`)?Response.json({data:order}):new Response(null,{status:404}));
  const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/orders/${id}`]} future={{v7_startTransition:true,v7_relativeSplatPath:true}}><Routes><Route path="/orders/:id" element={<OrderDetails/>}/></Routes></MemoryRouter></QueryClientProvider>);
  const panel=within(await screen.findByRole('region',{name:'Delivery progress'}));
  expect(panel.getByRole('status').textContent).toContain('Preparing');
  expect(panel.queryByText('Tracking number')).toBeNull();
  Object.assign(order,{status:'SHIPPED',carrier:'Example Courier',trackingNumber:'PKG-123'});
  fireEvent.click(panel.getByRole('button',{name:'Refresh delivery status'}));
  expect(await panel.findByText('PKG-123')).toBeTruthy();
  expect(panel.getByText('Example Courier')).toBeTruthy();
  expect(panel.getByRole('status').textContent).toContain('In transit');
  order.deliveryIssue='FAILED';
  fireEvent.click(panel.getByRole('button',{name:'Refresh delivery status'}));
  expect(await panel.findByText('Delivery unsuccessful')).toBeTruthy();
});
test('a customer denied access can switch accounts and return to the same admin page',async()=>{
  const customer={user:{id:'customer',email:'buyer@example.test',name:'Buyer',role:'CUSTOMER',active:true},csrfToken:'customer-token'};
  const admin={user:{id:'admin',email:'admin@example.test',name:'Admin',role:'ADMIN',active:true},csrfToken:'admin-token'};
  let current:typeof customer|null=customer;
  const requests=vi.fn((input:RequestInfo|URL,init?:RequestInit)=>{
    const {pathname}=new URL(String(input),'http://localhost');
    if(pathname.endsWith('/auth/session'))return Response.json({data:current});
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
