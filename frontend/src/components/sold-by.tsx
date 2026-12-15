import {Link} from 'react-router-dom';
import type {Product} from '../api/erd';

export function SoldBy({seller}:{seller:Product['seller']}){
  return <span className="sold-by">Sold by {seller?<Link to={`/shops/${seller.id}`}>{seller.name}</Link>:<strong>ShopEase</strong>}</span>;
}
