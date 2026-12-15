import { handleBlogRequest } from './_blog.js';

export async function onRequest(context) {
  return handleBlogRequest(context.request, context.env, context);
}
