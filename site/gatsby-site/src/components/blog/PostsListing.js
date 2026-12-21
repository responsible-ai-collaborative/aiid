import React from 'react';
import PostPreview from './PostPreview';
import PrismicPostPreview from './PrismicPostPreview';

export default function PostsListing({ posts, mdxBlogPosts }) {
  let sortedPosts = [];

  // Add an mdx field to each object and flatten the structure
  const mdxBlogPostsWithFlag = mdxBlogPosts.map((post) => ({
    ...post,
    date: post.frontmatter.date,
    mdx: true,
  }));

  const postsWithFlag = posts.map((post) => ({
    ...post,
    articleNumber: post.node.articleNumber,
    date: post.node.data.date,
    mdx: false,
  }));

  const mergedPosts = [...mdxBlogPostsWithFlag, ...postsWithFlag];

  sortedPosts = mergedPosts.sort(
    (a, b) => new Date(b.date) - new Date(a.date) || b.articleNumber - a.articleNumber
  );

  return (
    <>
      <div className="tw-post-listing">
        {sortedPosts.map((p) => {
          return p.mdx ? (
            <PostPreview key={p.fields.slug} post={p} />
          ) : (
            <PrismicPostPreview key={p.node.data.slug} post={p.node} />
          );
        })}
      </div>
    </>
  );
}
