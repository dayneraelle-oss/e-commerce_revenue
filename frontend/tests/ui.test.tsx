// @vitest-environment jsdom
import {afterEach,expect,test,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ApiError,peso,queryString} from '../src/api/erd';
import {ErrorMessage,Pagination} from '../src/components/erd-ui';
afterEach(cleanup);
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
