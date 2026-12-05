import {authorize} from '@/lib/supabase';
import {NextResponse} from 'next/server';
import {z} from 'zod';
export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){const {client}=await authorize();const {id}=await params;if(!z.string().uuid().safeParse(id).success)return new Response('Not found',{status:404});const {data:file,error}=await client.from('submission_files').select('path').eq('id',id).maybeSingle();if(error||!file)return new Response('Not found',{status:404});const result=await client.storage.from('submissions').createSignedUrl(file.path,120);if(result.error||!result.data)return new Response('File unavailable',{status:404});return NextResponse.redirect(result.data.signedUrl,{headers:{'Cache-Control':'no-store'}});}
