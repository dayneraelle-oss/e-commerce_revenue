import sharp from 'sharp';
import {Problem} from '../core';

export const photoTypes=['image/jpeg','image/png','image/webp'];
export const photoLimit=5*1024*1024;

export async function normalizePhoto(input:unknown){
  if(!Buffer.isBuffer(input) || !input.length || input.length>photoLimit) throw new Problem(422,'INVALID_PHOTO','Choose a JPEG, PNG or WebP photo up to 5 MB');
  try{
    const image=sharp(input,{limitInputPixels:24_000_000,failOn:'error'});
    const {format,pages}=await image.metadata();
    if(!format||!['jpeg','png','webp'].includes(format)||(pages??1)>1) throw new Error('Unsupported photo format');
    return await image.rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true}).webp({quality:85}).toBuffer();
  }catch{throw new Problem(422,'INVALID_PHOTO','Choose a valid, non-animated JPEG, PNG or WebP photo (up to 24 megapixels)');}
}
