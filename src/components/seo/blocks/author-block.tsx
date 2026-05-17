import React from 'react';

/* eslint-disable @next/next/no-img-element -- Author images may come from CMS URLs outside next/image config. */

interface AuthorBlockProps {
  name: string;
  role: string;
  bio: string;
  image?: string;
  credentials?: string[];
  socials?: { platform: string; url: string }[];
}

export const AuthorBlock: React.FC<AuthorBlockProps> = ({ 
  name, 
  role, 
  bio, 
  image, 
  credentials,
  socials 
}) => {
  return (
    <div className="my-16 p-10 bg-white border border-slate-200 rounded-[40px] flex flex-col md:flex-row gap-8 items-center md:items-start text-center md:text-left shadow-sm">
      {image && (
        <img 
          src={image} 
          alt={name} 
          className="w-24 h-24 md:w-32 md:h-32 rounded-full object-cover border-4 border-slate-50"
        />
      )}
      <div className="flex-1">
        <div className="mb-4">
          <h3 className="text-2xl font-extrabold text-slate-900">{name}</h3>
          <p className="text-blue-600 font-bold text-sm uppercase tracking-wider">{role}</p>
        </div>
        
        {credentials && (
          <div className="flex flex-wrap gap-2 mb-4 justify-center md:justify-start">
            {credentials.map((cred, i) => (
              <span key={i} className="px-3 py-1 bg-slate-100 text-slate-600 text-xs font-bold rounded-full border border-slate-200">
                {cred}
              </span>
            ))}
          </div>
        )}

        <p className="text-slate-600 leading-relaxed text-lg mb-6 max-w-2xl">
          {bio}
        </p>

        {socials && (
          <div className="flex gap-4 justify-center md:justify-start">
            {socials.map((social, i) => (
              <a 
                key={i} 
                href={social.url} 
                className="text-slate-400 hover:text-blue-600 font-bold text-sm underline underline-offset-4"
              >
                {social.platform}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
