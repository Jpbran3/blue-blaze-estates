import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function Homes() {
  const homes = await prisma.listing.findMany({
    where: { status: "available", rentPrice: { gt: 0 } },
    include: { city: true },
    orderBy: { title: "asc" },
  });
  return <>
    <Header />
    <main id="main-content" className="mx-auto max-w-4xl px-6 py-14">
      <h1 className="font-display mb-8 text-3xl font-bold text-blue-900">Available homes</h1>
      {!homes.length && <p>No homes are available right now. Please check back soon.</p>}
      {homes.map(home => (
        <article key={home.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 py-6">
          <div>
            <h2 className="text-xl font-semibold">{home.title}</h2>
            <p>{home.city.name} · {home.bedrooms} bed · {home.bathrooms} bath · ${home.rentPrice.toLocaleString()}/mo</p>
            <Link className="text-blue-900 underline" href={`/cities/${home.city.slug}#${home.id}`}>View listing</Link>
          </div>
          <Link className="rounded-lg bg-blue-900 px-5 py-3 text-white" href={`/apply?unit=${home.id}`}>Apply for this home</Link>
        </article>
      ))}
    </main>
    <Footer />
  </>;
}
