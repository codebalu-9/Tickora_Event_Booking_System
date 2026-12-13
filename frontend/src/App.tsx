import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CalendarClock, CalendarDays, CheckCircle2, ChevronRight, CircleDollarSign, CircleHelp, CirclePlay, CircleUserRound, Clock3, Eye, Images, Info, LayoutDashboard, LogOut, Mail, MapPin, Menu, Music2, PieChart, Plus, Search, ShieldCheck, Star, Ticket, TrendingUp, Users, X, Zap } from "lucide-react";

type EventItem = { _id:string; eventCode:string; name:string; category:string; venue:string; dateTime:string; ticketPrice:number; availableSeats:number; totalSeats:number; imageUrl:string; galleryImages?:string[]; description:string; status?:"PUBLISHED"|"DRAFT" };
type BookingItem = { _id:string; bookingReference:string; tickets:number; ticketPriceAtBooking:number; totalPrice:number; bookingDate:string; status:"CONFIRMED"|"CANCELLED"; event?:Pick<EventItem,"_id"|"name"|"imageUrl"|"category"|"venue"|"dateTime"> };
type AdminBookingRow = Pick<BookingItem,"_id"|"bookingReference"|"tickets"|"totalPrice"|"bookingDate"|"status"> & {user?:{name:string;email:string};event?:Pick<EventItem,"name"|"venue">};
type AdminDashboardData = {kpis:{totalEvents:number;totalBookings:number;availableSeats:number;confirmedBookings:number;ticketsSold:number;totalRevenue:number;upcomingEventCount:number};recentBookings:AdminBookingRow[];categoryDistribution:{_id:string;count:number}[];salesTrend:{_id:string;ticketsSold:number}[];upcomingEvents:EventItem[]};

class ApiError extends Error {
  status:number;
  constructor(message:string, status:number) {
    super(message);
    this.name="ApiError";
    this.status=status;
  }
}

const fallbackEvents: EventItem[] = [
  {_id:"1",eventCode:"CONCERT-001",name:"Neon Nights Live",category:"Concert",venue:"Madhapur Arena, Hyderabad",dateTime:"2027-01-24T19:30:00",ticketPrice:1299,availableSeats:420,totalSeats:800,imageUrl:"https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1000&q=85",description:"An immersive live music experience featuring spectacular performances, light shows and a thrilling festival atmosphere."},
  {_id:"2",eventCode:"TECH-002",name:"FutureTech Summit 2027",category:"Conference",venue:"HICC, Hyderabad",dateTime:"2027-02-06T09:00:00",ticketPrice:2499,availableSeats:650,totalSeats:900,imageUrl:"https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1000&q=85",description:"Meet the builders shaping the future of AI, cloud, products and digital innovation."},
  {_id:"3",eventCode:"SPORT-003",name:"Hyderabad Premier League",category:"Sports",venue:"Rajiv Gandhi International Cricket Stadium, Hyderabad",dateTime:"2027-02-14T18:00:00",ticketPrice:899,availableSeats:1200,totalSeats:3000,imageUrl:"https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?auto=format&fit=crop&w=1000&q=85",description:"Feel the intensity of a premier cricket evening with elite talent and a stadium-size celebration."},
  {_id:"4",eventCode:"THEA-004",name:"The Classical Theatre",category:"Theatre",venue:"Ravindra Bharathi",dateTime:"2027-03-02T20:00:00",ticketPrice:699,availableSeats:180,totalSeats:500,imageUrl:"https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=1000&q=85",description:"A beautifully staged theatrical performance blending timeless stories with contemporary design."},
  {_id:"5",eventCode:"FEST-005",name:"Colours of Culture",category:"Festival",venue:"Public Gardens, Hyderabad",dateTime:"2027-03-19T16:00:00",ticketPrice:499,availableSeats:760,totalSeats:1200,imageUrl:"https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1000&q=85",description:"A vibrant cultural festival of music, art, craft, food and unforgettable community moments."},
  {_id:"6",eventCode:"BUS-006",name:"Business Growth Forum",category:"Conference",venue:"Novotel Convention Centre",dateTime:"2027-04-09T10:00:00",ticketPrice:1899,availableSeats:320,totalSeats:600,imageUrl:"https://images.unsplash.com/photo-1475721027785-f74eccf877e2?auto=format&fit=crop&w=1000&q=85",description:"Practical leadership and growth insights from founders, operators and global business minds."},
  {_id:"7",eventCode:"SPORT-004",name:"Hyderabad Hoops Showdown",category:"Sports",venue:"Gachibowli Indoor Stadium, Hyderabad",dateTime:"2027-03-14T18:30:00",ticketPrice:799,availableSeats:680,totalSeats:1000,imageUrl:"https://images.unsplash.com/photo-1546519638-68e109498ffc?auto=format&fit=crop&w=1000&q=85",description:"Catch a fast-paced basketball showdown with local rivals, big plays and a packed arena atmosphere."},
  {_id:"8",eventCode:"SPORT-005",name:"Deccan Football Finals",category:"Sports",venue:"Gachibowli Stadium, Hyderabad",dateTime:"2027-03-28T19:00:00",ticketPrice:999,availableSeats:1450,totalSeats:2400,imageUrl:"https://images.unsplash.com/photo-1566577739112-5180d4bf9390?auto=format&fit=crop&w=1000&q=85",description:"Experience a high-energy football final with fierce competition and an electric crowd."}
];

function getCustomerToken(){return sessionStorage.getItem("tickora_session_token")||localStorage.getItem("tickora_token")}
function getStoredCustomer(){try{return JSON.parse(sessionStorage.getItem("tickora_session_user")||localStorage.getItem("tickora_user")||"null")}catch{return null}}
function saveCustomerSession(token:string,user:unknown,remember:boolean){
 localStorage.removeItem("tickora_token");localStorage.removeItem("tickora_user");sessionStorage.removeItem("tickora_session_token");sessionStorage.removeItem("tickora_session_user");
 const storage=remember?localStorage:sessionStorage;
 storage.setItem(remember?"tickora_token":"tickora_session_token",token);
 storage.setItem(remember?"tickora_user":"tickora_session_user",JSON.stringify(user));
}
function clearCustomerSession(){localStorage.removeItem("tickora_token");localStorage.removeItem("tickora_user");sessionStorage.removeItem("tickora_session_token");sessionStorage.removeItem("tickora_session_user")}
function updateStoredCustomer(user:unknown){const storage=sessionStorage.getItem("tickora_session_token")?sessionStorage:localStorage;storage.setItem(storage===sessionStorage?"tickora_session_user":"tickora_user",JSON.stringify(user))}

const apiBaseUrl=(import.meta.env.VITE_API_URL||"").replace(/\/+$/,"");
const resolveApiAssetUrls=<T,>(value:T):T=>{
  if(typeof value==="string"&&value.startsWith("/api/uploads/events/"))return `${apiBaseUrl}${value}` as T;
  if(Array.isArray(value))return value.map(item=>resolveApiAssetUrls(item)) as T;
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,resolveApiAssetUrls(item)])) as T;
  return value;
};
const api = async (path:string, options:RequestInit={}) => {
  const method=(options.method||"GET").toUpperCase();
  const adminRequest=path.startsWith("/admin/")||(path==="/events"&&method==="POST")||(path.startsWith("/events/")&&["PUT","DELETE"].includes(method))||(path.startsWith("/events/")&&path.endsWith("/add-seats")&&method==="POST");
  const token=adminRequest
    ?localStorage.getItem("tickora_admin_token")||localStorage.getItem("tickora_token")
    :getCustomerToken()||localStorage.getItem("tickora_admin_token");
  const headers=new Headers(options.headers);
  if(!(options.body instanceof FormData))headers.set("Content-Type","application/json");
  if(token)headers.set("Authorization",`Bearer ${token}`);
  const response = await fetch(`${apiBaseUrl}/api${path}`,{...options,headers});
  if(!response.ok){const body=await response.json().catch(()=>({message:"Request failed"}));throw new ApiError(body.message||"Request failed",response.status)}
  if(response.status===204)return null;
  const result=await response.json();
  return apiBaseUrl?resolveApiAssetUrls(result):result;
};
const rupees=(n:number)=>`₹${n.toLocaleString("en-IN")}`;
const dateText=(v:string)=>new Date(v).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"});
const timeText=(v:string)=>new Date(v).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
const currentCustomer=()=>{const user=getStoredCustomer();return user&&typeof user.name==="string"&&typeof user.email==="string"?{name:user.name,email:user.email}:null};
const currentAdmin=()=>{try{const user=JSON.parse(localStorage.getItem("tickora_admin_user")||"null");if(user?.role==="ADMIN"&&typeof user.name==="string"&&typeof user.email==="string")return{name:user.name,email:user.email};const legacyUser=JSON.parse(localStorage.getItem("tickora_user")||"null");return legacyUser?.role==="ADMIN"&&typeof legacyUser.name==="string"&&typeof legacyUser.email==="string"?{name:legacyUser.name,email:legacyUser.email}:null}catch{return null}};
const notifyCustomerAuthChanged=()=>window.dispatchEvent(new Event("tickora-customer-auth-changed"));
function useCurrentTime(){const [now,setNow]=useState(()=>Date.now());useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30_000);return ()=>window.clearInterval(timer)},[]);return now}

function Logo(){return <div className="logo"><img className="logo-image" src="/TICKORA%20Purple%20Ticket%20Logo.png" alt="Tickora"/></div>}
function EventImage({event,className=""}:{event:EventItem,className?:string}){return <img className={className||"event-image"} src={event.imageUrl} alt={event.name} loading="lazy" onError={(e)=>{e.currentTarget.src="https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1000&q=80"}}/>}

function CustomerHeader(){
 const [user,setUser]=useState<{name:string}|null>(()=>currentCustomer());
 const navigate=useNavigate();
 useEffect(()=>{const refresh=()=>setUser(currentCustomer());window.addEventListener("tickora-customer-auth-changed",refresh);window.addEventListener("tickora-customer-profile-updated",refresh);return ()=>{window.removeEventListener("tickora-customer-auth-changed",refresh);window.removeEventListener("tickora-customer-profile-updated",refresh)}},[]);
 const logout=()=>{clearCustomerSession();setUser(null);notifyCustomerAuthChanged();navigate("/")};
 return <header className="customer-header"><Logo/><nav className="nav-links"><NavLink to="/">Discover</NavLink><NavLink to="/events">Events</NavLink><NavLink to="/my-bookings">My Bookings</NavLink></nav><div className="header-actions">{user?<><Link to="/profile" className="btn btn-secondary"><CircleUserRound size={18}/>{user.name.split(" ")[0]}</Link><button type="button" className="btn btn-secondary" onClick={logout}><LogOut size={17}/>Logout</button></>:<><Link className="btn btn-secondary" to="/login">Login</Link><Link className="btn btn-primary" to="/register">Register</Link></>}</div></header>
}
function CustomerFooter(){return <footer className="events-footer"><div className="events-footer-brand"><Logo/><p>Find your next unforgettable moment with Tickora.</p></div><div><strong>Quick Links</strong><Link to="/">Discover</Link><Link to="/events">All Events</Link><Link to="/my-bookings">My Bookings</Link></div><div><strong>Support</strong><Link to="/my-bookings">My Bookings</Link><Link to="/login">Sign In</Link><Link to="/register">Create Account</Link></div><div><strong>Community</strong><p>Explore local events and make memories together.</p><Link to="/events">Browse Experiences</Link></div><div className="events-footer-bottom">© 2027 Tickora. Discover Experiences. Book Memories.</div></footer>}
function CustomerMembership(){
 const [isCustomerLoggedIn,setIsCustomerLoggedIn]=useState(()=>Boolean(getCustomerToken()));
 useEffect(()=>{
  const updateLoginState=()=>setIsCustomerLoggedIn(Boolean(getCustomerToken()));
  window.addEventListener("tickora-customer-auth-changed",updateLoginState);
  window.addEventListener("storage",updateLoginState);
  return ()=>{window.removeEventListener("tickora-customer-auth-changed",updateLoginState);window.removeEventListener("storage",updateLoginState)}
 },[]);
 if(isCustomerLoggedIn)return null;
 return <section className="events-membership"><div><span>THE TICKORA COMMUNITY</span><h2>Become a Member</h2><p>Get early access and discover even more unforgettable experiences.</p><Link to="/register" className="btn btn-primary">Learn More About Membership <ChevronRight size={16}/></Link></div></section>
}
function CustomerLayout({children,home=false,eventsPage=false}:{children:React.ReactNode;home?:boolean;eventsPage?:boolean}){return <div className={home?"app home-page":eventsPage?"app events-app":"app"}><CustomerHeader/>{children}<CustomerFooter/></div>}

function EventCard({event,actionLabel="View Details"}:{event:EventItem;actionLabel?:string}){
 const now=useCurrentTime(); const soldOut=event.availableSeats<1; const eventEnded=new Date(event.dateTime).getTime()<=now; const unavailable=soldOut||eventEnded;
 return <article className={`event-card${eventEnded?" event-card-ended":""}`}><div className="event-card-media"><EventImage event={event}/>{eventEnded&&<span className="event-ended-badge"><CheckCircle2 size={14}/>EVENT ENDED</span>}</div><div className="event-body"><div className="event-meta"><span className="pill">{event.category}</span><span>{timeText(event.dateTime)}</span></div><h3>{event.name}</h3><div className="event-info"><CalendarDays size={14}/>{dateText(event.dateTime)}</div><div className="event-info"><MapPin size={14}/>{event.venue}</div><div className="event-footer"><div><span className="price">{rupees(event.ticketPrice)}</span><div style={{fontSize:11,color:"#94A3B8"}}>onwards</div></div>{unavailable?<button className="btn btn-primary event-action-disabled" type="button" disabled style={{height:40}}>{eventEnded?"Event Ended":"Sold Out"}</button>:<Link className="btn btn-primary" style={{height:40}} to={`/events/${event._id}`}>{actionLabel}</Link>}</div></div></article>
}

function Home(){
 const [events,setEvents]=useState(fallbackEvents); useEffect(()=>{api("/events?includeEnded=true&limit=50").then(v=>{setEvents(Array.isArray(v.events)?v.events:fallbackEvents)}).catch(()=>{})},[]);
 const now=useCurrentTime(); const upcomingEvents=events.filter(event=>new Date(event.dateTime).getTime()>now); const endedEvents=events.filter(event=>new Date(event.dateTime).getTime()<=now).sort((a,b)=>new Date(b.dateTime).getTime()-new Date(a.dateTime).getTime());
 const [search,setSearch]=useState(""); const navigate=useNavigate();
 const [suggestionsOpen,setSuggestionsOpen]=useState(false);
 const [location,setLocation]=useState(""); const [eventDate,setEventDate]=useState("");
 const dateInputRef=useRef<HTMLInputElement>(null);
 const openDatePicker=()=>{const input=dateInputRef.current;if(!input)return;input.focus();if(typeof input.showPicker==="function")input.showPicker()};
 const submitHomeSearch=(event:React.FormEvent<HTMLFormElement>)=>{event.preventDefault();const params=new URLSearchParams();if(search.trim())params.set("search",search.trim());if(location)params.set("venue",location);if(eventDate)params.set("date",eventDate);const query=params.toString();navigate(query?`/events?${query}`:"/events")};
 const openCategory=(name:string)=>navigate(`/events?category=${encodeURIComponent(name)}`);
 const searchMatches=search.trim()?events.filter(event=>`${event.name} ${event.venue} ${event.category}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0,5):[];
 const selectSuggestion=(event:EventItem)=>{setSuggestionsOpen(false);navigate(`/events/${event._id}`)};
 const categories=[["Concert","Music2"],["Conference","ShieldCheck"],["Sports","Trophy"],["Theatre","Theatre"],["Festival","Sparkles"]];
 return <CustomerLayout home>
  <section className="hero">
   <div className="hero-content">
    <div className="hero-eyebrow"><span className="hero-eyebrow-dot" aria-hidden="true"/>LIVE · LOCAL · UNFORGETTABLE</div>
    <h1>Discover Experiences<br/>Worth <span className="gradient-text">Remembering</span></h1>
    <p>Explore concerts, conferences, sports and unforgettable experiences around you.</p>
    <div className="hero-actions">
     <button className="btn btn-primary" onClick={()=>navigate("/events")}>Explore Events <ChevronRight size={17}/></button>
     <button className="btn btn-secondary" onClick={()=>document.getElementById("trending")?.scrollIntoView({behavior:"smooth"})}><CirclePlay size={19}/>Discover Trending</button>
    </div>
   </div>
   <form className="search-shell" id="home-search" onSubmit={submitHomeSearch}>
    <div className="search-field home-search-field"><Search size={19}/><input value={search} onChange={e=>{setSearch(e.target.value);setSuggestionsOpen(true)}} onFocus={()=>setSuggestionsOpen(true)} onBlur={()=>window.setTimeout(()=>setSuggestionsOpen(false),120)} aria-label="Search events or venues" aria-autocomplete="list" aria-expanded={suggestionsOpen&&!!search.trim()} aria-controls="home-event-suggestions" placeholder="Search events or venues..."/>
     {suggestionsOpen&&search.trim()&&<div className="home-search-suggestions" id="home-event-suggestions" role="listbox">{searchMatches.length?searchMatches.map(event=><button type="button" role="option" aria-selected="false" className="home-search-suggestion" key={event._id} onMouseDown={e=>e.preventDefault()} onClick={()=>selectSuggestion(event)}><span className="home-search-suggestion-title">{event.name}</span><span className="home-search-suggestion-meta">{event.category} · {event.venue}</span></button>):<span className="home-search-no-results">No matching events</span>}</div>}
    </div>
    <div className="search-field"><MapPin size={19}/><select value={location} onChange={e=>setLocation(e.target.value)} aria-label="Location"><option value="">All locations</option><option value="Hyderabad">Hyderabad</option><option value="Bengaluru">Bengaluru</option></select></div>
    <div className="search-field"><button type="button" className="search-date-trigger" aria-label="Open event date picker" onClick={openDatePicker}><CalendarDays size={19}/></button><input ref={dateInputRef} type="date" aria-label="Event date" value={eventDate} onChange={e=>setEventDate(e.target.value)}/></div>
    <button type="submit" className="btn btn-primary">Search Events <ChevronRight size={17}/></button>
   </form>
   <div className="hero-benefits" aria-label="Why book with Tickora">
    <div className="hero-benefit"><Zap/><span><strong>Instant Booking</strong><small>Book in seconds</small></span></div>
    <div className="hero-benefit"><ShieldCheck/><span><strong>Secure &amp; Reliable</strong><small>Your data is safe</small></span></div>
    <div className="hero-benefit"><Users/><span><strong>Trusted by Millions</strong><small>Join a growing community</small></span></div>
    <div className="hero-benefit"><Star/><span><strong>Unforgettable Moments</strong><small>Create lasting memories</small></span></div>
   </div>
  </section>
  <section className="container"><div className="section-heading"><div><h2><span>Explore</span> <span className="section-title-accent">categories</span></h2><p>Find experiences that match your energy</p></div></div><div className="category-grid">{categories.map(([name,icon])=>{const Icon=(icon==="Music2"?Music2:icon==="ShieldCheck"?ShieldCheck:icon==="Trophy"?Users:icon==="Theatre"?Ticket:CalendarDays);return <div key={name} className="category-card" onClick={()=>openCategory(name)}><div className="category-icon"><Icon size={28}/></div><span>{name}</span></div>})}</div></section>
  {upcomingEvents.length>0&&<section className="container" id="trending" style={{paddingTop:10}}><div className="section-heading"><div><h2><span>Featured</span> <span className="section-title-accent">events</span></h2><p>Handpicked experiences happening near you</p></div><Link to="/events" style={{color:"#A78BFA"}}>View all events →</Link></div><div className="event-grid">{upcomingEvents.slice(0,3).map(e=><EventCard key={e._id} event={e}/>)}</div></section>}
  {upcomingEvents.length>3&&<section className="container" style={{paddingTop:20}}><div className="section-heading"><div><h2><span>Trending</span> <span className="section-title-accent">this month</span></h2><p>The events everyone is talking about</p></div></div><div className="event-grid">{upcomingEvents.slice(3).map(e=><EventCard key={e._id} event={e}/>)}</div></section>}
  <section className="container" style={{paddingTop:20}}><div className="section-heading"><div><h2><span>Why</span> <span className="section-title-accent">choose Tickora</span></h2><p>Simple, secure and thoughtfully designed</p></div></div><div className="why"><div className="why-item"><div className="why-icon"><ShieldCheck/></div><div><h3>Secure booking</h3><p>Protected payments and verified ticket inventory.</p></div></div><div className="why-item"><div className="why-icon"><Ticket/></div><div><h3>Instant confirmation</h3><p>Get your booking reference immediately.</p></div></div><div className="why-item"><div className="why-icon"><Users/></div><div><h3>Curated experiences</h3><p>Premium events selected for every interest.</p></div></div></div></section>
  <section className="promo"><div><h2>Make room for more moments</h2><p>Discover a new experience every week.</p></div><button className="btn btn-secondary" onClick={()=>navigate("/events")}>Explore all events</button></section>
  {endedEvents.length>0&&<section className="container events-ended-section"><div className="events-section-heading"><div><h2>Ended Events</h2><p>Past experiences, kept here for you to revisit.</p></div><span className="events-count">{endedEvents.length} events</span></div><div className="event-grid events-grid">{endedEvents.map(event=><EventCard key={event._id} event={event}/>)}</div></section>}
 </CustomerLayout>
}

function EventsPage(){
 const [searchParams,setSearchParams]=useSearchParams();
 const [events,setEvents]=useState(fallbackEvents);
 const now=useCurrentTime();
 const category=searchParams.get("category")||"";
 const search=searchParams.get("search")||"";
 const sort=searchParams.get("sort")||"date";
 const venue=searchParams.get("venue")||"";
 const dateRange=searchParams.get("dateRange")||"all";
 const exactDate=searchParams.get("date")||"";
 const priceRange=searchParams.get("priceRange")||"all";
 const guestCount=searchParams.get("guests")||"1";
 const updateFilter=(key:string,value:string,defaultValue="")=>setSearchParams(previous=>{const params=new URLSearchParams(previous);if(key==="dateRange")params.delete("date");if(key==="date")params.delete("dateRange");if(value===defaultValue)params.delete(key);else params.set(key,value);return params},{replace:true});
 useEffect(()=>{
  const now=new Date(); now.setHours(0,0,0,0);
  const exactDateStart=exactDate?new Date(`${exactDate}T00:00:00`):null;
  const end=new Date(exactDateStart||now);
  if(exactDateStart)end.setHours(23,59,59,999);
  else if(dateRange!=="all"){end.setDate(end.getDate()+Number(dateRange));end.setHours(23,59,59,999)}
  const filterResults=(sourceEvents:EventItem[])=>sourceEvents.filter((event:EventItem)=>{
   const eventDate=new Date(event.dateTime);
   const searchText=search.trim().toLowerCase();
   const matchesSearch=!searchText||`${event.name} ${event.venue}`.toLowerCase().includes(searchText);
   const matchesDate=exactDateStart?eventDate>=exactDateStart&&eventDate<=end:dateRange==="all"||(eventDate>=now&&eventDate<=end);
   const matchesPrice=priceRange==="all"||(priceRange==="under1000"&&event.ticketPrice<1000)||(priceRange==="1000-2500"&&event.ticketPrice>=1000&&event.ticketPrice<=2500)||(priceRange==="2500+"&&event.ticketPrice>=2500);
   return (!category||event.category===category)&&matchesSearch&&(!venue||event.venue.toLowerCase().includes(venue.toLowerCase()))&&matchesDate&&matchesPrice&&event.availableSeats>=Number(guestCount);
  }).sort((a:EventItem,b:EventItem)=>sort==="price"?a.ticketPrice-b.ticketPrice:new Date(a.dateTime).getTime()-new Date(b.dateTime).getTime());
  const params=new URLSearchParams({sort,limit:"50",includeEnded:"true",...(category?{category}:{}),...(search?{search}:{}),...(venue?{venue}:{})});
  if(exactDateStart||dateRange!=="all"){params.set("from",(exactDateStart||now).toISOString());params.set("to",end.toISOString())}
  if(priceRange==="under1000")params.set("maxPrice","999");
  if(priceRange==="1000-2500"){params.set("minPrice","1000");params.set("maxPrice","2500")}
  if(priceRange==="2500+")params.set("minPrice","2500");
  api(`/events?${params}`).then(v=>{
   const sourceEvents=Array.isArray(v.events)?v.events:fallbackEvents;
   setEvents(filterResults(sourceEvents))
  }).catch(()=>setEvents(filterResults(fallbackEvents)))
 },[category,search,sort,venue,dateRange,exactDate,priceRange,guestCount]);
 const hasActiveFilters=!!(category||search||venue||exactDate)||dateRange!=="all"||priceRange!=="all"||guestCount!=="1";
 const showFeaturedSections=!hasActiveFilters;
 const upcomingEvents=events.filter(event=>new Date(event.dateTime).getTime()>now);
 const endedEvents=events.filter(event=>new Date(event.dateTime).getTime()<=now).sort((a,b)=>new Date(b.dateTime).getTime()-new Date(a.dateTime).getTime());
 const topEvents=showFeaturedSections?upcomingEvents.slice(0,3):upcomingEvents;
 const featuredConcerts=upcomingEvents.filter(event=>event.category.toLowerCase()==="concert").slice(0,3);
 const featuredSports=upcomingEvents.filter(event=>event.category.toLowerCase()==="sports").slice(0,3);
 const submitEventSearch=(event:React.FormEvent<HTMLFormElement>)=>{event.preventDefault();document.getElementById("events-results")?.scrollIntoView({behavior:"smooth",block:"start"})};
 return <CustomerLayout eventsPage><main className="events-page">
  <section className="events-hero">
   <div className="events-hero-copy"><h1>Find Your Event</h1><p>Discover exciting events near you.</p></div>
   <form className="events-search-bar" onSubmit={submitEventSearch}>
    <label><span>Location</span><div><MapPin size={19}/><input aria-label="Location" value={venue} onChange={e=>updateFilter("venue",e.target.value)} placeholder="City or Zip code"/></div></label>
    <label><span>Date</span><div><CalendarDays size={19}/><select aria-label="Event date range" value={exactDate?"selected-date":dateRange} onChange={e=>{if(e.target.value!=="selected-date")updateFilter("dateRange",e.target.value,"all")}}>{exactDate&&<option value="selected-date">{dateText(`${exactDate}T00:00:00`)}</option>}<option value="all">All dates</option><option value="7">Next 7 days</option><option value="30">Next 30 days</option><option value="90">Next 90 days</option></select></div></label>
    <label><span>Tickets</span><div><Ticket size={19}/><select aria-label="Ticket price range" value={priceRange} onChange={e=>updateFilter("priceRange",e.target.value,"all")}><option value="all">Any amount</option><option value="under1000">Under ₹1,000</option><option value="1000-2500">₹1,000 - ₹2,500</option><option value="2500+">₹2,500+</option></select></div></label>
    <label><span>Guests</span><div><Users size={19}/><select aria-label="Number of guests" value={guestCount} onChange={e=>updateFilter("guests",e.target.value,"1")}><option value="1">1 or more</option><option value="2">2 or more</option><option value="4">4 or more</option><option value="6">6 or more</option></select></div></label>
    <button type="submit" aria-label="Search events"><Search size={22}/></button>
   </form>
  </section>
  <section className="events-section" id="events-results">
   <div className="events-section-heading"><div><h1>{hasActiveFilters?"Search Results":"Top Events"}</h1><p>{hasActiveFilters?`${upcomingEvents.length} upcoming events match your filters`:"Discover the events everyone is talking about"}</p></div><Link to="/events" className="events-view-all">View All <ChevronRight size={15}/></Link></div>
   <details className="events-filter-panel">
    <summary><Search size={14}/>Search &amp; Filters</summary>
    <div className="events-toolbar">
     <label className="events-search"><Search size={17}/><input aria-label="Search events" value={search} onChange={e=>updateFilter("search",e.target.value)} placeholder="Search events or venues"/></label>
     <select aria-label="Filter by category" value={category} onChange={e=>updateFilter("category",e.target.value)}><option value="">All categories</option>{["Concert","Conference","Sports","Theatre","Festival","Other"].map(c=><option key={c} value={c}>{c}</option>)}</select>
     <select aria-label="Sort events" value={sort} onChange={e=>updateFilter("sort",e.target.value,"date")}><option value="date">Upcoming</option><option value="price">Price</option></select>
    </div>
   </details>
   {topEvents.length?<div className="event-grid events-grid">{topEvents.map(event=><EventCard key={event._id} event={event} actionLabel="Get Tickets"/>)}</div>:<p className="events-empty">No upcoming events match your search. Ended events are listed below.</p>}
  </section>
  {showFeaturedSections&&featuredConcerts.length>0&&<section className="events-section">
   <div className="events-section-heading"><div><h2>Featured Concerts</h2><p>Feel the energy of live music</p></div><Link to="/events?category=Concert" className="events-view-all">View All <ChevronRight size={15}/></Link></div>
   <div className="event-grid events-grid">{featuredConcerts.map(event=><EventCard key={event._id} event={event} actionLabel="Get Tickets"/>)}</div>
  </section>}
  {showFeaturedSections&&featuredSports.length>0&&<section className="events-section">
   <div className="events-section-heading"><div><h2>Featured Sports</h2><p>Don't miss the next big match</p></div><Link to="/events?category=Sports" className="events-view-all">View All <ChevronRight size={15}/></Link></div>
   <div className="event-grid events-grid">{featuredSports.map(event=><EventCard key={event._id} event={event} actionLabel="Get Tickets"/>)}</div>
  </section>}
  {showFeaturedSections&&upcomingEvents.length>0&&<section className="events-section">
   <div className="events-section-heading"><div><h2>All Events</h2><p>Browse every experience currently available</p></div><span className="events-count">{upcomingEvents.length} events</span></div>
   <div className="event-grid events-grid">{upcomingEvents.map(event=><EventCard key={event._id} event={event} actionLabel="Get Tickets"/>)}</div>
  </section>}
  {endedEvents.length>0&&<section className="events-section events-ended-section"><div className="events-section-heading"><div><h2>Ended Events</h2><p>These events have already taken place.</p></div><span className="events-count">{endedEvents.length} events</span></div><div className="event-grid events-grid">{endedEvents.map(event=><EventCard key={event._id} event={event}/>)}</div></section>}
  <CustomerMembership/>
 </main></CustomerLayout>
}

function EventDetails(){
 const {id}=useParams(); const [event,setEvent]=useState(fallbackEvents.find(e=>e._id===id)||fallbackEvents[0]); const [qty,setQty]=useState(1); const [activeTab,setActiveTab]=useState<"about"|"highlights"|"gallery"|"location"|"faq">("about"); const [loginDialogOpen,setLoginDialogOpen]=useState(false); const navigate=useNavigate(); const loginDialogRef=useRef<HTMLDialogElement|null>(null);
 useEffect(()=>{api(`/events/${id}`).then(setEvent).catch(()=>{})},[id]);
 useEffect(()=>{const dialog=loginDialogRef.current;if(!dialog)return;if(loginDialogOpen&&!dialog.open)dialog.showModal();else if(!loginDialogOpen&&dialog.open)dialog.close()},[loginDialogOpen]);
 const now=useCurrentTime(); const eventStarted=new Date(event.dateTime).getTime()<=now;
 const checkoutPath=`/checkout/${id}?tickets=${qty}`;
 const book=()=>{
  if(!getCustomerToken()){setLoginDialogOpen(true);return}
  navigate(checkoutPath);
 };
 const continueToCheckout=(path:"/login"|"/register")=>{setLoginDialogOpen(false);navigate(path,{state:{from:checkoutPath}})};
 return <CustomerLayout><main className="event-pdp">
  <nav className="event-pdp-breadcrumb" aria-label="Breadcrumb"><Link to="/">Discover</Link><ChevronRight size={14}/><Link to="/events">Events</Link><ChevronRight size={14}/><Link to={`/events?category=${encodeURIComponent(event.category)}`}>{event.category}</Link><ChevronRight size={14}/><span>{event.name}</span></nav>
  <section className="event-pdp-top">
   <div className="event-pdp-media"><EventImage event={event} className="event-pdp-cover"/><span className={`event-pdp-live${eventStarted?" event-pdp-ended":""}`}><i/>{eventStarted?"Event Ended":"Event experience"}</span></div>
   <aside className="event-pdp-summary">
    <span className="event-pdp-category"><Music2 size={15}/>{event.category}</span>
    <h1>{event.name}</h1>
    <p className="event-pdp-description">{event.description}</p>
    <div className="event-pdp-availability"><span><Star size={16}/>{event.availableSeats.toLocaleString("en-IN")} seats available</span><span><ShieldCheck size={16}/>Secure booking</span></div>
    <div className="event-pdp-facts">
     <div><CalendarDays size={19}/><span><strong>{dateText(event.dateTime)}</strong><small>{timeText(event.dateTime)}</small></span></div>
     <div><MapPin size={19}/><span><strong>{event.venue}</strong><small>Event venue</small></span></div>
    </div>
    <div className="event-pdp-booking">
     <div className="event-pdp-price"><span>Price per ticket</span><strong>{rupees(event.ticketPrice)}</strong></div>
     <div className="event-pdp-quantity"><span>Quantity</span><span><button aria-label="Remove one ticket" onClick={()=>setQty(q=>Math.max(1,q-1))} disabled={qty<=1}>−</button><strong>{qty}</strong><button aria-label="Add one ticket" onClick={()=>setQty(q=>Math.min(event.availableSeats,q+1))} disabled={qty>=event.availableSeats}>+</button></span></div>
     <div className="event-pdp-price-breakdown">{rupees(event.ticketPrice)} × {qty} {qty===1?"ticket":"tickets"}</div>
     <div className="event-pdp-total"><span>Total for {qty} {qty===1?"ticket":"tickets"}</span><strong>{rupees(event.ticketPrice*qty)}</strong></div>
     <button className="btn btn-primary event-pdp-book-button" onClick={book} disabled={event.availableSeats<1||eventStarted}>{eventStarted?"Event Ended":event.availableSeats<1?"Sold Out":"Review Booking"}<ChevronRight size={18}/></button>
     <small className="event-pdp-book-note">Review your details before confirming</small>
    </div>
   </aside>
  </section>
  <nav className="event-pdp-tabs" aria-label="Event information">
   <button type="button" className={activeTab==="about"?"active":""} aria-pressed={activeTab==="about"} onClick={()=>setActiveTab("about")}><CirclePlay size={16}/>About</button>
   <button type="button" className={activeTab==="highlights"?"active":""} aria-pressed={activeTab==="highlights"} onClick={()=>setActiveTab("highlights")}><Star size={16}/>Highlights</button>
   <button type="button" className={activeTab==="gallery"?"active":""} aria-pressed={activeTab==="gallery"} onClick={()=>setActiveTab("gallery")}><Images size={16}/>Gallery</button>
   <button type="button" className={activeTab==="location"?"active":""} aria-pressed={activeTab==="location"} onClick={()=>setActiveTab("location")}><MapPin size={16}/>Location</button>
   <button type="button" className={activeTab==="faq"?"active":""} aria-pressed={activeTab==="faq"} onClick={()=>setActiveTab("faq")}><CircleHelp size={16}/>FAQ</button>
  </nav>
  <div className="event-pdp-tab-content" aria-live="polite">
   {activeTab==="about"&&<div className="event-pdp-content">
    <div className="event-pdp-main-column"><section className="event-pdp-section"><h2>About the Event</h2><p>{event.description}</p><p>Join us at {event.venue} on {dateText(event.dateTime)} for an experience made to be enjoyed live. Choose your ticket quantity above to see your total before booking.</p><div className="event-pdp-perks"><span><Zap size={17}/>Live experience</span><span><Ticket size={17}/>Easy ticket booking</span><span><ShieldCheck size={17}/>Secure checkout</span></div></section></div>
    <aside className="event-pdp-side-column">
     <section className="event-pdp-side-card"><h2>Event Highlights</h2><div className="event-pdp-highlights event-pdp-highlights-list"><div><span className="event-pdp-highlight-icon"><Music2 size={18}/></span><span><strong>Event type</strong><small>{event.category}</small></span></div><div><span className="event-pdp-highlight-icon"><CalendarDays size={18}/></span><span><strong>Date and time</strong><small>{dateText(event.dateTime)} · {timeText(event.dateTime)}</small></span></div><div><span className="event-pdp-highlight-icon"><Users size={18}/></span><span><strong>Tickets available</strong><small>{event.availableSeats.toLocaleString("en-IN")} seats remaining</small></span></div></div></section>
     <section className="event-pdp-side-card"><h2>Location</h2><div className="event-pdp-location-icon"><MapPin size={20}/></div><strong>{event.venue}</strong><p>{dateText(event.dateTime)} · {timeText(event.dateTime)}</p><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue)}`} target="_blank" rel="noreferrer">View on map<ChevronRight size={15}/></a></section>
    </aside>
   </div>}
   {activeTab==="highlights"&&<section className="event-pdp-tab-panel event-pdp-section"><h2>Event Highlights</h2><p>Quick details to help you plan your visit to {event.name}.</p><div className="event-pdp-highlights"><div><span className="event-pdp-highlight-icon"><Music2 size={18}/></span><span><strong>Event type</strong><small>{event.category}</small></span></div><div><span className="event-pdp-highlight-icon"><CalendarDays size={18}/></span><span><strong>Date and time</strong><small>{dateText(event.dateTime)} · {timeText(event.dateTime)}</small></span></div><div><span className="event-pdp-highlight-icon"><Users size={18}/></span><span><strong>Tickets available</strong><small>{event.availableSeats.toLocaleString("en-IN")} seats remaining</small></span></div></div></section>}
   {activeTab==="gallery"&&<section className="event-pdp-tab-panel event-pdp-section event-pdp-gallery"><h2>Event Gallery</h2><div className="event-pdp-gallery-grid">{[event.imageUrl,...(event.galleryImages||[])].map((image,index)=><img key={`${image}-${index}`} className="event-pdp-gallery-image" src={image} alt={`${event.name} gallery image ${index+1}`} loading="lazy"/>)}</div></section>}
   {activeTab==="location"&&<section className="event-pdp-tab-panel event-pdp-section event-pdp-location-panel"><div><h2>Event Location</h2><p>Join us at this venue for {event.name}.</p><div className="event-pdp-location-details"><span className="event-pdp-location-icon"><MapPin size={20}/></span><div><strong>{event.venue}</strong><small>{dateText(event.dateTime)} · {timeText(event.dateTime)}</small></div></div><a className="event-pdp-map-link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue)}`} target="_blank" rel="noreferrer">View on map<ChevronRight size={15}/></a></div><div className="event-pdp-map-card"><iframe title={`Map showing ${event.venue}`} src={`https://maps.google.com/maps?q=${encodeURIComponent(event.venue)}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade"/></div></section>}
   {activeTab==="faq"&&<section className="event-pdp-tab-panel event-pdp-section"><h2>Frequently Asked Questions</h2><details><summary>How do I book tickets?<ChevronRight size={17}/></summary><p>Choose the number of tickets in the booking panel, review the total, then select Book Tickets.</p></details><details><summary>Where will the event take place?<ChevronRight size={17}/></summary><p>{event.venue}</p></details><details><summary>Where can I see my booking?<ChevronRight size={17}/></summary><p>After a successful booking, you’ll be taken to My Bookings to review your reservation.</p></details></section>}
  </div>
  <dialog ref={loginDialogRef} className="event-login-dialog" aria-labelledby="event-login-title" aria-describedby="event-login-description" onCancel={event=>{event.preventDefault();setLoginDialogOpen(false)}} onClick={event=>{if(event.target===event.currentTarget)setLoginDialogOpen(false)}}>
   <div className="event-login-dialog-content"><button className="event-login-dialog-close" type="button" aria-label="Close sign-in prompt" onClick={()=>setLoginDialogOpen(false)}><X size={18}/></button><span className="event-login-dialog-icon"><Ticket size={23}/></span><span className="event-login-dialog-kicker">ONE MORE STEP</span><h2 id="event-login-title">Log in to continue</h2><p id="event-login-description">Sign in or create an account to reserve your tickets. We’ll keep your event and ticket selection ready for you.</p><div className="event-login-dialog-summary"><span>{event.name}</span><strong>{qty} {qty===1?"ticket":"tickets"} · {rupees(event.ticketPrice*qty)}</strong></div><div className="event-login-dialog-actions"><button className="event-login-register" type="button" onClick={()=>continueToCheckout("/register")}>Create account</button><button className="event-login-continue" type="button" onClick={()=>continueToCheckout("/login")}>Log in</button></div></div>
  </dialog>
 </main></CustomerLayout>
}

function Checkout(){
  const {id}=useParams(); const location=useLocation(); const navigate=useNavigate();
  const requestedTickets=Number(new URLSearchParams(location.search).get("tickets")||"1");
  const [event,setEvent]=useState<EventItem|null>(null); const [quantity,setQuantity]=useState(Number.isSafeInteger(requestedTickets)&&requestedTickets>0?requestedTickets:1);
  const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
  const customer=currentCustomer(); const checkoutPath=`${location.pathname}${location.search}`; const now=useCurrentTime();
  useEffect(()=>{
   if(!getCustomerToken()){navigate("/login",{replace:true,state:{from:checkoutPath}});return}
   let active=true;
   api(`/events/${id}`).then((value:EventItem)=>{if(active){setEvent(value);setQuantity(current=>Math.min(Math.max(1,current),Math.max(1,value.availableSeats)))}}).catch((requestError:unknown)=>{
    if(requestError instanceof ApiError&&requestError.status===401){clearCustomerSession();notifyCustomerAuthChanged();navigate("/login",{replace:true,state:{from:checkoutPath}});return}
    if(active)setError(requestError instanceof Error?requestError.message:"Unable to load this event.")
   }).finally(()=>{if(active)setLoading(false)});
   return ()=>{active=false}
  },[checkoutPath,id,navigate]);
  const confirmBooking=async()=>{
   if(!event)return;
   setError("");
   try{
    setBusy(true);
    const booking=await api(`/events/${id}/book`,{method:"POST",body:JSON.stringify({tickets:quantity})});
    navigate(`/booking-success/${booking._id}`,{state:{booking}});
   }catch(requestError){
    if(requestError instanceof ApiError&&requestError.status===401){clearCustomerSession();notifyCustomerAuthChanged();navigate("/login",{replace:true,state:{from:checkoutPath}});return}
    setError(requestError instanceof Error?requestError.message:"Unable to confirm your booking.")
   }finally{setBusy(false)}
  };
  if(loading)return <CustomerLayout><main className="booking-flow-page"><div className="booking-flow-message" role="status">Loading booking details...</div></main></CustomerLayout>;
  if(!event)return <CustomerLayout><main className="booking-flow-page"><div className="booking-flow-message" role="alert"><h1>Unable to continue</h1><p>{error||"This event could not be found."}</p><Link className="btn btn-secondary" to="/events"><ArrowLeft size={17}/>Browse events</Link></div></main></CustomerLayout>;
  const soldOut=event.availableSeats<1; const eventStarted=new Date(event.dateTime).getTime()<=now;
  return <CustomerLayout><main className="booking-flow-page">
   <Link className="booking-flow-back" to={`/events/${event._id}`}><ArrowLeft size={16}/>Back to event</Link>
   <header className="booking-flow-heading"><span>SECURE CHECKOUT · STEP 1 OF 2</span><h1>Review your booking</h1><p>Confirm the event, ticket quantity, and attendee details before reserving your seats.</p></header>
   <div className="booking-flow-grid">
    <section className="booking-flow-card">
     <h2>Event details</h2>
     <div className="booking-flow-event"><img src={event.imageUrl} alt={event.name}/><div><span className="pill">{event.category}</span><h3>{event.name}</h3><p><CalendarDays size={15}/>{dateText(event.dateTime)} · {timeText(event.dateTime)}</p><p><MapPin size={15}/>{event.venue}</p></div></div>
     <div className="booking-flow-divider"/>
     <h2>Attendee details</h2>
     <div className="booking-flow-attendee"><div><CircleUserRound size={18}/><span><small>Booking for</small><strong>{customer?.name||"Your Tickora account"}</strong></span></div><div><Mail size={18}/><span><small>Confirmation email</small><strong>{customer?.email||"Account email on file"}</strong></span></div></div>
     <div className="booking-flow-ticket-control"><div><strong>Tickets</strong><small>{event.availableSeats.toLocaleString("en-IN")} seats available</small></div><div><button type="button" aria-label="Remove one ticket" onClick={()=>setQuantity(current=>Math.max(1,current-1))} disabled={quantity<=1}>−</button><strong>{quantity}</strong><button type="button" aria-label="Add one ticket" onClick={()=>setQuantity(current=>Math.min(event.availableSeats,current+1))} disabled={quantity>=event.availableSeats}>+</button></div></div>
    </section>
    <aside className="booking-flow-card booking-flow-summary">
     <h2>Price summary</h2>
     <div><span>{rupees(event.ticketPrice)} × {quantity} {quantity===1?"ticket":"tickets"}</span><strong>{rupees(event.ticketPrice*quantity)}</strong></div>
     <div><span>Fees</span><strong>{rupees(0)}</strong></div>
     <div className="booking-flow-total"><span>Total</span><strong>{rupees(event.ticketPrice*quantity)}</strong></div>
     <p className="booking-flow-payment-note">No online payment is collected in this checkout. Confirming reserves your tickets.</p>
     {error&&<p className="booking-flow-error" role="alert">{error}</p>}
     <button className="btn btn-primary" type="button" onClick={confirmBooking} disabled={busy||soldOut||eventStarted}>{busy?"Confirming...":soldOut?"Sold out":eventStarted?"Event started":"Confirm booking"}<ChevronRight size={17}/></button>
     <small><ShieldCheck size={14}/>Your booking is linked to your Tickora account.</small>
    </aside>
   </div>
  </main></CustomerLayout>
}

function BookingSuccess(){
  const {id}=useParams(); const location=useLocation(); const navigate=useNavigate();
  const routeBooking=(location.state as {booking?:BookingItem}|null)?.booking;
  const [booking,setBooking]=useState<BookingItem|null>(()=>routeBooking&&routeBooking._id===id?routeBooking:null);
  const [loading,setLoading]=useState(!routeBooking||routeBooking._id!==id); const [error,setError]=useState("");
  useEffect(()=>{
   if(!getCustomerToken()){navigate("/login",{replace:true,state:{from:location.pathname}});return}
   if(booking?._id===id)return;
   let active=true;
   api("/bookings/me").then((rows:BookingItem[])=>{
    if(!active)return;
    const found=rows.find(item=>item._id===id);
    if(found)setBooking(found);else setError("We couldn't find this booking in your account.");
   }).catch((requestError:unknown)=>{
    if(requestError instanceof ApiError&&requestError.status===401){clearCustomerSession();notifyCustomerAuthChanged();navigate("/login",{replace:true,state:{from:location.pathname}});return}
    if(active)setError(requestError instanceof Error?requestError.message:"Unable to load this booking.")
   }).finally(()=>{if(active)setLoading(false)});
   return ()=>{active=false}
  },[booking?._id,id,location.pathname,navigate]);
  useEffect(()=>{
   if(!booking)return;
   const timer=window.setTimeout(()=>navigate("/my-bookings",{replace:true}),8000);
   return ()=>window.clearTimeout(timer)
  },[booking,navigate]);
  if(loading)return <CustomerLayout><main className="booking-flow-page"><div className="booking-flow-message" role="status">Verifying your booking...</div></main></CustomerLayout>;
  if(!booking)return <CustomerLayout><main className="booking-flow-page"><div className="booking-flow-message" role="alert"><h1>Booking confirmation unavailable</h1><p>{error||"Please check My Bookings to confirm the reservation status."}</p><Link className="btn btn-primary" to="/my-bookings">Go to My Bookings</Link></div></main></CustomerLayout>;
  return <CustomerLayout><main className="booking-flow-page booking-success-page">
   <section className="booking-success-card">
    <span className="booking-success-icon"><CheckCircle2 size={40}/></span><span className="booking-flow-kicker">BOOKING CONFIRMED</span>
    <h1>Thank you for booking!</h1><p>Your tickets are reserved. Keep your booking reference handy for the event.</p>
    <div className="booking-success-reference"><small>Booking reference</small><strong>{booking.bookingReference}</strong></div>
    <div className="booking-success-details"><div><span>Event</span><strong>{booking.event?.name||"Event"}</strong></div><div><span>Tickets</span><strong>{booking.tickets} {booking.tickets===1?"ticket":"tickets"}</strong></div><div><span>Event date</span><strong>{booking.event?.dateTime?`${dateText(booking.event.dateTime)} · ${timeText(booking.event.dateTime)}`:"See event details"}</strong></div><div><span>Total</span><strong>{rupees(booking.totalPrice)}</strong></div></div>
    <div className="booking-success-actions"><Link className="btn btn-primary" to="/my-bookings">View My Bookings<ChevronRight size={17}/></Link>{booking.event?._id&&<Link className="btn btn-secondary" to={`/events/${booking.event._id}`}>View Event</Link>}</div>
    <small className="booking-success-redirect">Taking you to My Bookings in a few seconds...</small>
   </section>
  </main></CustomerLayout>
}

function AuthPage({register=false}:{register?:boolean}){
 const navigate=useNavigate(); const location=useLocation(); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [email,setEmail]=useState(()=>register?"":localStorage.getItem("tickora_remembered_email")||""); const [rememberMe,setRememberMe]=useState(()=>!register&&Boolean(localStorage.getItem("tickora_remembered_email")));
 const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const data=new FormData(e.currentTarget);setError("");
  const password=String(data.get("password")||"");
  if(register&&password!==String(data.get("confirmPassword")||"")){setError("Your passwords do not match.");return}
  try{
   setBusy(true);
   const path=register?"/auth/register":"/auth/login";
   const body=register?{name:data.get("name"),email,password}:{email,password};
   const result=await api(path,{method:"POST",body:JSON.stringify(body)});
   if(result.user.role==="ADMIN"){
    localStorage.setItem("tickora_admin_token",result.token);localStorage.setItem("tickora_admin_user",JSON.stringify(result.user));
   }else{
    saveCustomerSession(result.token,result.user,register||rememberMe);
    if(!register&&rememberMe)localStorage.setItem("tickora_remembered_email",String(email).trim().toLowerCase());
    else if(!register)localStorage.removeItem("tickora_remembered_email");
   }
   notifyCustomerAuthChanged();
   const from=(location.state as {from?:unknown}|null)?.from;
   const returnTo=typeof from==="string"&&from.startsWith("/")&&!from.startsWith("//")?from:null;
   navigate(returnTo||(result.user.role==="ADMIN"?"/admin/dashboard":"/"));
  }catch(error){setError(error instanceof Error?error.message:"Unable to sign in. Please try again.")}
  finally{setBusy(false)}
 };
 return <div className="auth-page"><div className="auth-art" style={{backgroundImage:"url('https://images.unsplash.com/photo-1506157786151-b8491531f063?auto=format&fit=crop&w=1400&q=85')"}}/><div className="auth-form-wrap"><form className="auth-card auth-card-modern" onSubmit={submit}>
  <Logo/><span className="auth-kicker">{register?"JOIN TICKORA":"WELCOME BACK"}</span><h1>{register?"Create your account":"Welcome back"}</h1><p className="auth-intro">{register?"Start discovering memorable experiences.":"Sign in to manage your bookings and saved events."}</p>
  {error&&<p role="alert" className="auth-form-error">{error}</p>}
  {register&&<div className="form-field"><label htmlFor="auth-name">Full name</label><input id="auth-name" name="name" placeholder="Your name" autoComplete="name" required/></div>}
  <div className="form-field"><label htmlFor="auth-email">Email address</label><input id="auth-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)} required/></div>
  <div className="form-field"><label htmlFor="auth-password">Password</label><input id="auth-password" name="password" type="password" placeholder={register?"At least 8 characters":"Enter your password"} autoComplete={register?"new-password":"current-password"} minLength={register?8:undefined} required/></div>
  {register&&<div className="form-field"><label htmlFor="auth-confirm-password">Confirm password</label><input id="auth-confirm-password" name="confirmPassword" type="password" placeholder="Re-enter your password" autoComplete="new-password" minLength={8} required/></div>}
  {!register&&<label className="auth-remember-row"><input type="checkbox" checked={rememberMe} onChange={event=>setRememberMe(event.target.checked)}/><span>Remember me on this device</span></label>}
  <button className="btn btn-primary auth-submit-button" type="submit" disabled={busy}>{busy?"Please wait...":register?"Create Account":"Sign In"}</button>
  <p className="auth-switch-prompt">{register?"Already have an account?":"New to Tickora?"} <Link to={register?"/login":"/register"} state={location.state}>{register?"Sign in":"Create account"}</Link></p>
  {!register&&<p className="auth-admin-link">Administrator? <Link to="/admin/login">Admin login</Link></p>}
 </form></div></div>
}

function MyBookings(){
 const [bookings,setBookings]=useState<BookingItem[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [expandedBooking,setExpandedBooking]=useState<string|null>(null); const [cancellingId,setCancellingId]=useState<string|null>(null); const [bookingToCancel,setBookingToCancel]=useState<BookingItem|null>(null); const [filter,setFilter]=useState<"ALL"|"UPCOMING"|"PAST">("ALL"); const navigate=useNavigate(); const now=useCurrentTime(); const cancelDialogRef=useRef<HTMLDialogElement|null>(null);
 useEffect(()=>{const dialog=cancelDialogRef.current;if(!dialog)return;if(bookingToCancel&&!dialog.open)dialog.showModal();else if(!bookingToCancel&&dialog.open)dialog.close()},[bookingToCancel]);
 useEffect(()=>{
  if(!getCustomerToken()){navigate("/login",{replace:true,state:{from:"/my-bookings"}});return}
  let active=true;
  api("/bookings/me").then((rows:BookingItem[])=>{if(active)setBookings(rows)}).catch((requestError:unknown)=>{
   if(requestError instanceof ApiError&&requestError.status===401){clearCustomerSession();notifyCustomerAuthChanged();navigate("/login",{replace:true,state:{from:"/my-bookings"}});return}
   if(active)setError(requestError instanceof Error?requestError.message:"Unable to load your bookings.")
  }).finally(()=>{if(active)setLoading(false)});
  return ()=>{active=false}
 },[navigate]);
 const cancel=async()=>{
  if(!bookingToCancel)return;
  const id=bookingToCancel._id;
  setError("");setCancellingId(id);
  try{await api(`/bookings/${id}/cancel`,{method:"POST"});setBookings(current=>current.map(booking=>booking._id===id?{...booking,status:"CANCELLED"}:booking));setBookingToCancel(null)}
  catch(requestError){if(requestError instanceof ApiError&&requestError.status===401){clearCustomerSession();notifyCustomerAuthChanged();navigate("/login",{replace:true,state:{from:"/my-bookings"}});return}setError(requestError instanceof Error?requestError.message:"Unable to cancel this booking.");setBookingToCancel(null)}
  finally{setCancellingId(null)}
 };
 const isUpcoming=(booking:BookingItem)=>Boolean(booking.event?.dateTime&&new Date(booking.event.dateTime).getTime()>now);
 const upcomingCount=bookings.filter(isUpcoming).length;
 const pastCount=bookings.length-upcomingCount;
 const visibleBookings=bookings.filter(booking=>filter==="ALL"||(filter==="UPCOMING"?isUpcoming(booking):!isUpcoming(booking)));
 return <CustomerLayout><main className="my-bookings-page">
  <section className="my-bookings-hero"><div className="my-bookings-hero-inner"><div className="my-bookings-ticket-icon"><Ticket size={42}/><Star size={15}/></div><div><h1>My Bookings</h1><p>Track and manage all your event bookings in one place.</p></div></div></section>
  <section className="my-bookings-content">
   {error&&<div className="booking-flow-error" role="alert">{error}</div>}
   <div className="my-bookings-tabs" role="tablist" aria-label="Filter bookings">
    <button type="button" role="tab" aria-selected={filter==="ALL"} className={filter==="ALL"?"active":""} onClick={()=>setFilter("ALL")}><Ticket size={15}/>All Bookings <span>{bookings.length}</span></button>
    <button type="button" role="tab" aria-selected={filter==="UPCOMING"} className={filter==="UPCOMING"?"active":""} onClick={()=>setFilter("UPCOMING")}><Clock3 size={15}/>Upcoming <span>{upcomingCount}</span></button>
    <button type="button" role="tab" aria-selected={filter==="PAST"} className={filter==="PAST"?"active":""} onClick={()=>setFilter("PAST")}><CalendarDays size={15}/>Past Events <span>{pastCount}</span></button>
   </div>
   <div className="my-bookings-list">
    {loading?<div className="my-bookings-empty" role="status">Loading your bookings...</div>:visibleBookings.length?visibleBookings.map(booking=>{
     const expanded=expandedBooking===booking._id;
     const eventIsUpcoming=isUpcoming(booking);
     const canCancel=booking.status==="CONFIRMED"&&eventIsUpcoming;
     const statusLabel=booking.status==="CANCELLED"?"Cancelled":eventIsUpcoming?"Confirmed":"Event Ended";
     return <article className="my-booking-card" key={booking._id}>
      <img className="my-booking-image" src={booking.event?.imageUrl||fallbackEvents[0].imageUrl} alt={booking.event?.name||"Booked event"}/>
      <div className="my-booking-event">
       <span className={`my-booking-time-tag ${eventIsUpcoming?"upcoming":"past"}`}>{eventIsUpcoming?"Upcoming":"Event Ended"}</span>
       <h2>{booking.event?.name||"Event"}</h2>
       <div className="my-booking-meta"><span><CalendarDays size={13}/>{booking.event?.dateTime?dateText(booking.event.dateTime):"Date unavailable"}</span><span><MapPin size={13}/>{booking.event?.venue||"Venue unavailable"}</span></div>
       <span className="my-booking-reference">Booking ID: {booking.bookingReference}</span>
      </div>
      <div className="my-booking-ticket-summary"><Ticket size={22}/><div><strong>{booking.tickets} {booking.tickets===1?"Ticket":"Tickets"}</strong><b>{rupees(booking.totalPrice)}</b></div></div>
      <span className={`my-booking-status ${booking.status==="CANCELLED"?"cancelled":eventIsUpcoming?"confirmed":"completed"}`}><CheckCircle2 size={14}/>{statusLabel}</span>
      <div className="my-booking-actions">
       <button className="my-booking-view-button" type="button" aria-expanded={expanded} aria-controls={`booking-details-${booking._id}`} onClick={()=>setExpandedBooking(expanded?null:booking._id)}><Eye size={14}/>{expanded?"Hide Details":"View Details"}</button>
       {canCancel&&<button className="my-booking-cancel-button" type="button" onClick={()=>setBookingToCancel(booking)} disabled={cancellingId===booking._id}>{cancellingId===booking._id?"Cancelling...":"Cancel Booking"}</button>}
      </div>
      {expanded&&<div className="booking-details-expanded my-booking-details" id={`booking-details-${booking._id}`}><h3>Booking details</h3><div className="booking-detail-grid"><div><span>Event date</span><strong>{booking.event?.dateTime?`${dateText(booking.event.dateTime)} · ${timeText(booking.event.dateTime)}`:"Not available"}</strong></div><div><span>Venue</span><strong>{booking.event?.venue||"Not available"}</strong></div><div><span>Ticket price</span><strong>{rupees(booking.ticketPriceAtBooking||booking.totalPrice/booking.tickets)}</strong></div><div><span>Booked on</span><strong>{booking.bookingDate?dateText(booking.bookingDate):"Not available"}</strong></div></div>{booking.event?._id&&<Link className="booking-event-link" to={`/events/${booking.event._id}`}>View event details<ChevronRight size={15}/></Link>}{booking.status==="CONFIRMED"&&!canCancel&&<p className="booking-cancel-notice"><Info size={15}/>Bookings can only be cancelled before the event starts.</p>}</div>}
     </article>
    }):error?null:bookings.length?<div className="my-bookings-empty"><Ticket size={28}/><h2>No {filter==="UPCOMING"?"upcoming":filter==="PAST"?"past":""} bookings</h2><p>{filter==="UPCOMING"?"Your upcoming reservations will appear here.":"Try another filter to see your bookings."}</p></div>:<div className="my-bookings-empty"><Ticket size={30}/><h2>No bookings yet</h2><p>Explore events and book your next experience.</p><Link className="btn btn-primary" to="/events">Browse events</Link></div>}
   </div>
   <p className="my-bookings-cancel-notice"><Info size={15}/>You can cancel confirmed bookings only before the event starts.</p>
  </section>
  <dialog ref={cancelDialogRef} className="booking-cancel-dialog" aria-labelledby="booking-cancel-title" aria-describedby="booking-cancel-description" onCancel={event=>{event.preventDefault();if(!cancellingId)setBookingToCancel(null)}} onClick={event=>{if(event.target===event.currentTarget&&!cancellingId)setBookingToCancel(null)}}>
   {bookingToCancel&&<div className="booking-cancel-dialog-content"><div className="booking-cancel-dialog-icon"><AlertTriangle size={25}/></div><h2 id="booking-cancel-title">Cancel this booking?</h2><p id="booking-cancel-description">You’re about to cancel your booking for <strong>{bookingToCancel.event?.name||"this event"}</strong>. This action can’t be undone.</p><div className="booking-cancel-dialog-summary"><span>{bookingToCancel.tickets} {bookingToCancel.tickets===1?"ticket":"tickets"}</span><strong>{rupees(bookingToCancel.totalPrice)}</strong></div><div className="booking-cancel-dialog-actions"><button type="button" className="booking-keep-button" autoFocus disabled={cancellingId===bookingToCancel._id} onClick={()=>setBookingToCancel(null)}>Keep booking</button><button type="button" className="booking-confirm-cancel-button" disabled={cancellingId===bookingToCancel._id} onClick={()=>void cancel()}>{cancellingId===bookingToCancel._id?"Cancelling...":"Yes, cancel booking"}</button></div></div>}
  </dialog>
 </main></CustomerLayout>
}
function Profile(){
 const user=currentCustomer(); const [name,setName]=useState<string>(user?.name||""); const [busy,setBusy]=useState(false); const [error,setError]=useState(""); const [success,setSuccess]=useState("");
 const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()||"").join("")||"U";
 const save=async(event:React.FormEvent<HTMLFormElement>)=>{
  event.preventDefault();setError("");setSuccess("");setBusy(true);
  try{
   const result=await api("/profile",{method:"PUT",body:JSON.stringify({name:name.trim()})});
   updateStoredCustomer(result.user);setName(result.user.name);setSuccess("Your profile has been updated.");window.dispatchEvent(new Event("tickora-customer-profile-updated"));
  }catch(requestError){setError(requestError instanceof Error?requestError.message:"Unable to save your profile.")}
  finally{setBusy(false)}
 };
 return <CustomerLayout><main className="customer-profile-page">
  <header className="customer-profile-heading"><span className="customer-profile-avatar">{initials}</span><div><span className="customer-profile-kicker">ACCOUNT SETTINGS</span><h1>Your profile</h1><p>Keep your account details up to date.</p></div></header>
  <section className="customer-profile-card"><div className="customer-profile-card-heading"><div><h2>Personal information</h2><p>These details are associated with your Tickora account.</p></div><ShieldCheck size={22}/></div>
   <form onSubmit={save}><div className="customer-profile-fields"><div className="form-field"><label htmlFor="profile-name">Full name</label><input id="profile-name" value={name} onChange={event=>setName(event.target.value)} minLength={2} maxLength={80} autoComplete="name" required/></div><div className="form-field"><label htmlFor="profile-email">Email address</label><input id="profile-email" value={user?.email||""} readOnly aria-readonly="true"/><small>Your email address is used to sign in.</small></div></div>
    <div className="customer-profile-form-footer">{error&&<p className="customer-profile-message error" role="alert">{error}</p>}{success&&<p className="customer-profile-message success" role="status">{success}</p>}<button className="btn btn-primary" type="submit" disabled={busy||name.trim().length<2}>{busy?"Saving...":"Save changes"}</button></div>
   </form>
  </section>
 </main></CustomerLayout>
}

function AdminLayout({children}:{children:React.ReactNode}){
 const navigate=useNavigate(); const location=useLocation(); const [mobileMenuOpen,setMobileMenuOpen]=useState(false); const [user,setUser]=useState(currentAdmin());
 useEffect(()=>{const refreshUser=()=>setUser(currentAdmin());window.addEventListener("tickora-admin-user-updated",refreshUser);return ()=>window.removeEventListener("tickora-admin-user-updated",refreshUser)},[]);
 const links=[["/admin/dashboard","Overview",LayoutDashboard],["/admin/events","Manage Events",CalendarDays],["/admin/events/create","Create Event",Plus],["/admin/bookings","Manage Bookings",Ticket],["/admin/profile","Profile",CircleUserRound]] as const;
 const signOut=()=>{const adminToken=localStorage.getItem("tickora_admin_token");localStorage.removeItem("tickora_admin_token");localStorage.removeItem("tickora_admin_user");if(adminToken&&localStorage.getItem("tickora_token")===adminToken){localStorage.removeItem("tickora_token");localStorage.removeItem("tickora_user")}navigate("/admin/login")};
 const navigation=links.map(([to,label,Icon])=><NavLink key={to} to={to} end={to==="/admin/dashboard"} onClick={()=>setMobileMenuOpen(false)}><Icon size={18}/><span>{label}</span></NavLink>);
 return <div className="admin-shell">
  <aside className="admin-sidebar"><Logo/><nav className="admin-nav">{navigation}</nav><button className="admin-logout" type="button" onClick={signOut}><LogOut size={18}/><span>Logout</span></button></aside>
  <main className="admin-main">
   <header className="admin-topbar"><button className="admin-mobile-toggle" type="button" aria-label={mobileMenuOpen?"Close admin navigation":"Open admin navigation"} aria-expanded={mobileMenuOpen} onClick={()=>setMobileMenuOpen(open=>!open)}>{mobileMenuOpen?<X size={20}/>:<Menu size={20}/>}</button><div className="admin-topbar-title"><strong>Admin workspace</strong><span>Tickora Management</span></div><div className="admin-topbar-user"><CircleUserRound size={18}/><span>{user?.name||"Administrator"}</span><small>ADMIN</small></div></header>
   {mobileMenuOpen&&<nav className="admin-mobile-nav">{navigation}<button className="admin-logout" type="button" onClick={signOut}><LogOut size={18}/><span>Logout</span></button></nav>}
   <div className={`admin-content${location.pathname==="/admin/dashboard"?" admin-content-dashboard":location.pathname.startsWith("/admin/events")?" admin-content-events":location.pathname==="/admin/bookings"?" admin-content-bookings":location.pathname==="/admin/profile"?" admin-content-profile":""}`}>{children}</div>
  </main>
 </div>
}

function AdminLogin(){
 const navigate=useNavigate(); const location=useLocation(); const [busy,setBusy]=useState(false); const [error,setError]=useState("");
 const submit=async(e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();const data=new FormData(e.currentTarget);setError("");setBusy(true);try{const result=await api("/auth/login",{method:"POST",body:JSON.stringify({email:data.get("email"),password:data.get("password")})});if(result.user.role!=="ADMIN"){setError("This account does not have administrator access.");return}localStorage.setItem("tickora_admin_token",result.token);localStorage.setItem("tickora_admin_user",JSON.stringify(result.user));const from=(location.state as {from?:unknown}|null)?.from;const returnTo=typeof from==="string"&&from.startsWith("/admin/")&&from!=="/admin/login"?from:"/admin/dashboard";navigate(returnTo,{replace:true})}catch(requestError){setError(requestError instanceof Error?requestError.message:"Unable to sign in. Please try again.")}finally{setBusy(false)}};
 return <div className="auth-page"><div className="auth-art" style={{backgroundImage:"url(https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=1400&q=85)"}}/><div className="auth-form-wrap"><form className="auth-card" onSubmit={submit}><Logo/><h1 style={{fontSize:36,margin:"30px 0 8px"}}>Admin sign in</h1><p style={{color:"#94A3B8",marginBottom:25}}>Access the Tickora management console</p>{error&&<p role="alert" style={{color:"#fda4af",marginBottom:16}}>{error}</p>}<div className="form-field"><label>Email address</label><input name="email" type="email" autoComplete="username" required/></div><div className="form-field"><label>Password</label><input name="password" type="password" autoComplete="current-password" required/></div><button className="btn btn-primary" style={{width:"100%"}} disabled={busy}>{busy?"Signing in...":"Sign in to dashboard"}</button></form></div></div>
}

function AdminDashboard(){
 const [data,setData]=useState<AdminDashboardData|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 const [rangeDays,setRangeDays]=useState(30);
 useEffect(()=>{let active=true;api("/admin/dashboard").then((value:AdminDashboardData)=>{if(active)setData(value)}).catch((requestError:unknown)=>{if(active)setError(requestError instanceof Error?requestError.message:"Unable to load dashboard data.")}).finally(()=>{if(active)setLoading(false)});return ()=>{active=false}},[]);
 const categories=data?.categoryDistribution||[];
 const categoryTotal=categories.reduce((total,category)=>total+category.count,0);
 const categoryColors=["#245dff","#8b5cf6","#ffad32","#22c783","#ec4899","#06b6d4"];
 const categorySegments=categories.reduce<{category:AdminDashboardData["categoryDistribution"][number];color:string;start:number;end:number}[]>((segments,category,index)=>{
  const start=segments[segments.length-1]?.end||0;
  const end=start+(categoryTotal?category.count/categoryTotal*100:0);
  return [...segments,{category,color:categoryColors[index%categoryColors.length],start,end}];
 },[]);
 const categoryGradient=categorySegments.length?`conic-gradient(${categorySegments.map(segment=>`${segment.color} ${segment.start}% ${segment.end}%`).join(",")})`:"#e7eaf2";
 const salesSeries=(data?.salesTrend||[]).slice(-rangeDays).map(point=>({date:point._id,tickets:point.ticketsSold}));
 const chartLeft=48; const chartRight=620; const chartTop=14; const chartBottom=158;
 const chartMax=Math.max(1,...salesSeries.map(point=>point.tickets));
 const chartPoints=salesSeries.map((point,index)=>{
  const x=chartLeft+(index/(salesSeries.length-1||1))*(chartRight-chartLeft);
  const y=chartBottom-(point.tickets/chartMax)*(chartBottom-chartTop);
  return {x,y,...point};
 });
 const chartLine=chartPoints.map(point=>`${point.x},${point.y}`).join(" ");
 const chartArea=`${chartLeft},${chartBottom} ${chartLine} ${chartRight},${chartBottom}`;
 const xLabelIndexes=Array.from(new Set([0,Math.floor((rangeDays-1)*0.25),Math.floor((rangeDays-1)*0.5),Math.floor((rangeDays-1)*0.75),rangeDays-1]));
 const monthNames=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 const rangeOptions=[7,30,90];
 return <AdminLayout>
  <div className="admin-dashboard">
   <div className="admin-dashboard-heading"><div><h1>Overview</h1><p>Here’s what’s happening with your event platform today.</p></div><div className="admin-dashboard-actions"><label className="admin-range-select"><CalendarDays size={16}/><select aria-label="Select dashboard date range" value={rangeDays} onChange={event=>setRangeDays(Number(event.target.value))}><option value={7}>Last 7 Days</option><option value={30}>Last 30 Days</option><option value={90}>Last 90 Days</option></select></label><Link to="/admin/events/create" className="admin-create-event"><Plus size={17}/>Create Event</Link></div></div>
   {error&&<p role="alert" className="admin-error">{error}</p>}
   {loading?<div className="panel admin-loading" role="status">Loading dashboard data...</div>:data&&<>
    <div className="admin-metric-grid">{[
     {label:"Total Events",value:data.kpis.totalEvents.toLocaleString("en-IN"),note:"Events in your platform",Icon:CalendarDays,tone:"blue"},
     {label:"Tickets Sold",value:data.kpis.ticketsSold.toLocaleString("en-IN"),note:`${data.kpis.confirmedBookings.toLocaleString("en-IN")} confirmed bookings`,Icon:Ticket,tone:"green"},
     {label:"Total Revenue",value:rupees(data.kpis.totalRevenue),note:"From confirmed bookings",Icon:CircleDollarSign,tone:"red"},
     {label:"Upcoming Events",value:data.kpis.upcomingEventCount.toLocaleString("en-IN"),note:"Published and scheduled",Icon:CalendarClock,tone:"purple"}
    ].map(({label,value,note,Icon,tone})=><article className="admin-metric-card" key={label}><div className={`admin-metric-icon admin-metric-${tone}`}><Icon size={22}/></div><div className="admin-metric-content"><span>{label}</span><strong>{value}</strong><small>{note}</small></div></article>)}</div>
    <div className="admin-dashboard-grid">
     <section className="admin-dashboard-card admin-sales-card"><div className="admin-dashboard-card-heading"><div><h2><TrendingUp size={18}/>Ticket Sales Overview</h2><p>Confirmed tickets sold per day</p></div><div className="admin-range-tabs" aria-label="Sales chart range">{rangeOptions.map(days=><button type="button" key={days} aria-pressed={rangeDays===days} onClick={()=>setRangeDays(days)}>{days}D</button>)}</div></div><div className="admin-chart-wrap"><svg className="admin-sales-chart" viewBox="0 0 640 196" role="img" aria-label={`Daily confirmed ticket sales over the last ${rangeDays} days`} preserveAspectRatio="none"><defs><linearGradient id="sales-area-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#2563eb" stopOpacity=".22"/><stop offset="100%" stopColor="#2563eb" stopOpacity=".02"/></linearGradient></defs>{[0,1,2,3,4].map(tick=>{const y=chartBottom-tick/4*(chartBottom-chartTop);const label=Math.round(chartMax*tick/4);return <g key={tick}><line x1={chartLeft} x2={chartRight} y1={y} y2={y} className="admin-chart-gridline"/><text x={chartLeft-9} y={y+4} textAnchor="end" className="admin-chart-axis-label">{label.toLocaleString("en-IN")}</text></g>})}<polygon points={chartArea} fill="url(#sales-area-fill)"/><polyline points={chartLine} fill="none" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{chartPoints.filter((_,index)=>index%(Math.ceil(rangeDays/7))===0||index===chartPoints.length-1).map(point=><circle key={point.date} cx={point.x} cy={point.y} r="3.3" fill="#2563eb" stroke="#fff" strokeWidth="1.5"/>)}{xLabelIndexes.map(index=>{const point=chartPoints[index];const [,month,day]=point.date.split("-");return <text key={point.date} x={point.x} y={chartBottom+20} textAnchor={index===0?"start":index===rangeDays-1?"end":"middle"} className="admin-chart-axis-label">{Number(day)} {monthNames[Number(month)-1]}</text>})}</svg></div></section>
     <section className="admin-dashboard-card admin-category-card"><div className="admin-dashboard-card-heading"><div><h2><PieChart size={17}/>Bookings by Category</h2><p>Confirmed bookings by event type</p></div></div>{categories.length?<div className="admin-donut-layout"><div className="admin-donut" style={{background:categoryGradient}}><div><strong>{data.kpis.confirmedBookings.toLocaleString("en-IN")}</strong><span>Bookings</span></div></div><div className="admin-category-legend">{categorySegments.map(({category,color})=><div key={category._id}><i style={{backgroundColor:color}}/><span>{category._id}</span><strong>{categoryTotal?Math.round(category.count/categoryTotal*100):0}%</strong></div>)}</div></div>:<p className="admin-empty">No confirmed bookings to report.</p>}</section>
     <section className="admin-dashboard-card admin-recent-card"><div className="admin-dashboard-card-heading"><div><h2><Ticket size={17}/>Recent Bookings</h2></div><Link to="/admin/bookings">View All <ChevronRight size={15}/></Link></div><div className="admin-dashboard-table-wrap"><table className="admin-dashboard-table"><thead><tr><th>Booking ID</th><th>Customer</th><th>Event</th><th>Tickets</th><th>Amount</th><th>Status</th></tr></thead><tbody>{data.recentBookings.length?data.recentBookings.slice(0,5).map(booking=><tr key={booking._id}><td>{booking.bookingReference}</td><td>{booking.user?.name||"Customer"}</td><td>{booking.event?.name||"Event"}</td><td>{booking.tickets}</td><td>{rupees(booking.totalPrice)}</td><td><span className={`admin-booking-status admin-booking-${booking.status.toLowerCase()}`}><i/>{booking.status==="CONFIRMED"?"Confirmed":"Cancelled"}</span></td></tr>):<tr><td colSpan={6} className="admin-dashboard-empty-row">No bookings yet.</td></tr>}</tbody></table></div></section>
     <section className="admin-dashboard-card admin-upcoming-card"><div className="admin-dashboard-card-heading"><div><h2><Star size={17}/>Upcoming Events</h2></div><Link to="/admin/events">View All <ChevronRight size={15}/></Link></div>{data.upcomingEvents.length?<div className="admin-dashboard-upcoming-list">{data.upcomingEvents.slice(0,3).map(event=><article key={event._id}><img src={event.imageUrl} alt=""/><div className="admin-upcoming-info"><strong>{event.name}</strong><span><CalendarDays size={12}/>{dateText(event.dateTime)}<MapPin size={12}/>{event.venue}</span></div><small>{event.availableSeats.toLocaleString("en-IN")} seats left</small></article>)}</div>:<p className="admin-empty">No upcoming events are scheduled.</p>}</section>
    </div>
   </>}
  </div>
 </AdminLayout>
}

function AdminEvents(){
 const [events,setEvents]=useState<EventItem[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [addingSeatsFor,setAddingSeatsFor]=useState<string|null>(null);
 useEffect(()=>{let active=true;api("/admin/events").then((value:{events?:EventItem[]})=>{if(active)setEvents(value.events||[])}).catch((requestError:unknown)=>{if(active)setError(requestError instanceof Error?requestError.message:"Unable to load events.")}).finally(()=>{if(active)setLoading(false)});return ()=>{active=false}},[]);
 const removeEvent=async(event:EventItem)=>{if(!confirm(`Delete ${event.name}?`))return;setError("");try{await api(`/events/${event._id}`,{method:"DELETE"});setEvents(current=>current.filter(item=>item._id!==event._id))}catch(requestError){setError(requestError instanceof Error?requestError.message:"Unable to delete this event.")}};
 const addSeats=async(e:React.FormEvent<HTMLFormElement>,eventId:string)=>{e.preventDefault();const data=new FormData(e.currentTarget);const seats=Number(data.get("seats"));setError("");try{const updated=await api(`/events/${eventId}/add-seats`,{method:"POST",body:JSON.stringify({seats})}) as EventItem;setEvents(current=>current.map(event=>event._id===eventId?updated:event));setAddingSeatsFor(null)}catch(requestError){setError(requestError instanceof Error?requestError.message:"Unable to add seats.")}};
 return <AdminLayout><div className="admin-events-page"><div className="section-heading"><div><h1 style={{margin:0}}>Manage events</h1><p>Update event details and inventory</p></div><Link to="/admin/events/create" className="btn btn-primary"><Plus size={17}/>Create event</Link></div>{error&&<p role="alert" className="admin-error">{error}</p>}<div className="panel admin-events-table-panel"><div className="table-wrap"><table className="data-table admin-events-table"><thead><tr><th>Event</th><th>Code</th><th>Category</th><th>Venue</th><th>Date</th><th>Price</th><th>Seats</th><th>Status</th><th>Actions</th></tr></thead><tbody>{loading?<tr><td colSpan={9}>Loading events...</td></tr>:events.length?events.map(event=><tr key={event._id}><td><div style={{display:"flex",alignItems:"center",gap:9}}><img className="table-thumb" src={event.imageUrl} alt=""/><strong>{event.name}</strong></div></td><td>{event.eventCode}</td><td>{event.category}</td><td>{event.venue}</td><td>{dateText(event.dateTime)}</td><td>{rupees(event.ticketPrice)}</td><td>{event.availableSeats}/{event.totalSeats}</td><td><span className={`status status-${(event.status||"PUBLISHED").toLowerCase()}`}>{event.status||"PUBLISHED"}</span></td><td><div className="admin-event-actions"><Link to={`/admin/events/${event._id}/edit`}>Edit</Link><button type="button" onClick={()=>setAddingSeatsFor(current=>current===event._id?null:event._id)}>Add seats</button><button type="button" className="admin-delete-button" onClick={()=>removeEvent(event)}>Delete</button></div>{addingSeatsFor===event._id&&<form className="admin-add-seats-form" onSubmit={e=>addSeats(e,event._id)}><label>Seats to add<input aria-label={`Seats to add for ${event.name}`} name="seats" type="number" min="1" step="1" required/></label><button className="btn btn-primary" type="submit">Add</button></form>}</td></tr>):<tr><td colSpan={9}>No events found.</td></tr>}</tbody></table></div></div></div></AdminLayout>
}

const dateTimeInputValue=(value:string)=>{const date=new Date(value);if(Number.isNaN(date.getTime()))return "";return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)};
function EventForm(){
 const {id}=useParams();
 const navigate=useNavigate();
 const [event,setEvent]=useState<EventItem|null>(null);
 const [loadedId,setLoadedId]=useState<string|null>(null);
 const [preview,setPreview]=useState("");
 const [uploadedImageUrl,setUploadedImageUrl]=useState("");
 const [galleryImages,setGalleryImages]=useState<string[]>([]);
 const [error,setError]=useState("");
 const [saving,setSaving]=useState(false);
 const [uploadingImage,setUploadingImage]=useState(false);

 useEffect(()=>{
  if(!id)return;
  let active=true;
  api(`/events/${id}`).then((value:EventItem)=>{
   if(active){
    setEvent(value);
    setPreview(value.imageUrl);
    setUploadedImageUrl(value.imageUrl);
    setGalleryImages(value.galleryImages||[]);
    setLoadedId(id);
   }
  }).catch((requestError:unknown)=>{
   if(active){
    setError(requestError instanceof Error?requestError.message:"Unable to load this event.");
    setLoadedId(id);
   }
  });
  return ()=>{active=false};
 },[id]);

 const uploadImages=async(input:HTMLInputElement,target:"cover"|"gallery")=>{
  const files=Array.from(input.files||[]);
  if(!files.length)return;
  const allowedTypes=["image/jpeg","image/png","image/webp"];
  if(files.some(file=>!allowedTypes.includes(file.type))){
   setError("Choose JPG, PNG, or WebP image files only.");
   input.value="";
   return;
  }
  if(files.some(file=>file.size>5*1024*1024)){
   setError("Each image must be 5 MB or smaller.");
   input.value="";
   return;
  }
  if(target==="cover"&&files.length!==1){
   setError("Choose one cover image.");
   input.value="";
   return;
  }
  if(target==="gallery"&&galleryImages.length+files.length>8){
   setError("An event can have up to 8 gallery images.");
   input.value="";
   return;
  }
  const formData=new FormData();
  files.forEach(file=>formData.append("images",file));
  setError("");
  setUploadingImage(true);
  try{
   const result=await api("/admin/uploads/events",{method:"POST",body:formData}) as {imageUrls:string[]};
   if(target==="cover"){
    setUploadedImageUrl(result.imageUrls[0]);
    setPreview(result.imageUrls[0]);
   }else{
    setGalleryImages(current=>[...current,...result.imageUrls]);
   }
  }catch(requestError){
   setError(requestError instanceof Error?requestError.message:"Unable to upload this image.");
  }finally{
   setUploadingImage(false);
   input.value="";
  }
 };

 const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(uploadingImage){
   setError("Wait for the image upload to finish before saving.");
   return;
  }
  const imageUrl=uploadedImageUrl||event?.imageUrl;
  if(!imageUrl){
   setError("Upload an event image before publishing.");
   return;
  }
  const data=new FormData(e.currentTarget);
  const body={
   eventCode:data.get("code"),
   name:data.get("name"),
   description:data.get("description"),
   category:data.get("category"),
   venue:data.get("venue"),
   dateTime:data.get("date"),
   ticketPrice:Number(data.get("price")),
   totalSeats:Number(data.get("seats")),
   imageUrl,
   galleryImages
  };
  setError("");
  setSaving(true);
  try{
   await api(id?`/events/${id}`:"/events",{method:id?"PUT":"POST",body:JSON.stringify(body)});
   navigate("/admin/events");
  }catch(requestError){
   setError(requestError instanceof Error?requestError.message:"Unable to save this event.");
  }finally{
   setSaving(false);
  }
 };

 const loading=Boolean(id)&&loadedId!==id;
 if(loading)return <AdminLayout><div className="admin-events-page admin-event-form-page"><div className="panel">Loading event details...</div></div></AdminLayout>;
 if(id&&event?._id!==id)return <AdminLayout><div className="admin-events-page admin-event-form-page"><div className="panel" role="alert">{error||"Event not found."}<p><Link to="/admin/events">Back to events</Link></p></div></div></AdminLayout>;
 return <AdminLayout><div className="admin-events-page admin-event-form-page">
  <div className="section-heading"><div><h1 style={{margin:0}}>{id?"Edit event":"Create event"}</h1><p>{id?"Update event information":"Publish a new experience"}</p></div></div>
  {error&&<p role="alert" className="admin-error">{error}</p>}
  <form className="admin-event-form" onSubmit={submit}>
   <div className="panel admin-event-details-panel">
    <div className="admin-event-form-row"><div className="form-field"><label>Event name</label><input name="name" defaultValue={event?.name||""} required/></div><div className="form-field"><label>Event code</label><input name="code" defaultValue={event?.eventCode||""} required/></div></div>
    <div className="form-field"><label>Description</label><textarea className="admin-event-description" name="description" minLength={3} maxLength={2000} defaultValue={event?.description||""} required/><small className="admin-event-field-help">Add at least 3 characters describing the event.</small></div>
    <div className="admin-event-form-row"><div className="form-field"><label>Category</label><select className="admin-event-category" name="category" defaultValue={event?.category||"Concert"}>{["Concert","Conference","Sports","Theatre","Festival","Other"].map(category=><option key={category}>{category}</option>)}</select></div><div className="form-field"><label>Venue</label><input name="venue" defaultValue={event?.venue||""} required/></div></div>
    <div className="admin-event-form-row admin-event-form-three"><div className="form-field"><label>Date &amp; time</label><input name="date" type="datetime-local" defaultValue={event?dateTimeInputValue(event.dateTime):""} required/></div><div className="form-field"><label>Ticket price</label><input name="price" type="number" min="1" step="0.01" defaultValue={event?.ticketPrice||""} required/></div><div className="form-field"><label>Total seats</label><input name="seats" type="number" min="1" step="1" defaultValue={event?.totalSeats||""} required/></div></div>
    <button className="btn btn-primary" disabled={saving||uploadingImage}>{uploadingImage?"Uploading image...":saving?"Saving...":id?"Save changes":"Publish event"}</button>
   </div>
   <div className="panel admin-event-image-panel">
    <label className="admin-image-preview-label">Main cover image</label>
    {preview?<img className="admin-image-preview" src={preview} alt="Event preview"/>:<div className="admin-image-placeholder"><Images size={30}/><span>Image preview will appear here</span></div>}
    <label className="admin-image-upload"><Images size={17}/><span>{uploadingImage?"Uploading image...":preview?"Change cover image":"Choose cover image"}</span><input aria-label="Upload main cover image" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage} onChange={event=>void uploadImages(event.currentTarget,"cover")}/></label>
    <p className="admin-image-upload-help">Choose one JPG, PNG, or WebP image. Maximum file size: 5 MB.</p>
    <div className="admin-gallery-heading"><strong>Gallery images</strong><span>{galleryImages.length}/8</span></div>
    {galleryImages.length>0&&<div className="admin-gallery-preview">{galleryImages.map((image,index)=><div className="admin-gallery-thumbnail" key={`${image}-${index}`}><img src={image} alt={`Gallery image ${index+1}`}/><button type="button" aria-label={`Remove gallery image ${index+1}`} disabled={uploadingImage} onClick={()=>setGalleryImages(current=>current.filter((_,imageIndex)=>imageIndex!==index))}><X size={14}/></button></div>)}</div>}
    <label className="admin-image-upload admin-gallery-upload"><Images size={17}/><span>{uploadingImage?"Uploading images...":"Add gallery images"}</span><input aria-label="Upload gallery images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploadingImage||galleryImages.length>=8} onChange={event=>void uploadImages(event.currentTarget,"gallery")}/></label>
    <p className="admin-image-upload-help">Select multiple images at once. Up to 8 gallery images, 5 MB each.</p>
   </div>
  </form>
 </div></AdminLayout>
}
function AdminBookings(){
 const [rows,setRows]=useState<AdminBookingRow[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [searchText,setSearchText]=useState(""); const [status,setStatus]=useState(""); const [filters,setFilters]=useState({search:"",status:""}); const [page,setPage]=useState(1); const [pages,setPages]=useState(1); const [total,setTotal]=useState(0);
 useEffect(()=>{let active=true;const query=new URLSearchParams({page:String(page),limit:"20"});if(filters.search)query.set("search",filters.search);if(filters.status)query.set("status",filters.status);api(`/admin/bookings?${query}`).then((value:{bookings:AdminBookingRow[];pagination:{pages:number;total:number}})=>{if(active){setRows(value.bookings);setPages(value.pagination.pages);setTotal(value.pagination.total);setError("")}}).catch((requestError:unknown)=>{if(active)setError(requestError instanceof Error?requestError.message:"Unable to load bookings.")}).finally(()=>{if(active)setLoading(false)});return ()=>{active=false}},[filters,page]);
 const applyValues=useCallback((nextSearch:string,nextStatus:string)=>{const nextFilters={search:nextSearch.trim(),status:nextStatus};const changed=nextFilters.search!==filters.search||nextFilters.status!==filters.status;if(!changed&&page===1)return;setLoading(true);if(page!==1)setPage(1);if(changed)setFilters(nextFilters)},[filters.search,filters.status,page]);
 useEffect(()=>{const timer=window.setTimeout(()=>applyValues(searchText,status),300);return ()=>window.clearTimeout(timer)},[applyValues,searchText,status]);
 const applyFilters=(e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();applyValues(searchText,status)};
 return <AdminLayout><div className="admin-bookings-page"><div className="section-heading"><div><h1 style={{margin:0}}>Manage bookings</h1><p>Review customer reservations and their status</p></div></div>{error&&<p role="alert" className="admin-error">{error}</p>}<section className="panel admin-bookings-panel"><form className="admin-booking-filters" onSubmit={applyFilters}><label><span>Search</span><input aria-label="Search bookings" value={searchText} onChange={event=>setSearchText(event.target.value)} placeholder="Reference, customer, email, or event"/></label><label><span>Status</span><select aria-label="Filter bookings by status" value={status} onChange={event=>setStatus(event.target.value)}><option value="">All statuses</option><option value="CONFIRMED">Confirmed</option><option value="CANCELLED">Cancelled</option></select></label><button className="btn btn-primary" type="submit"><Search size={16}/>Apply filters</button></form><div className="table-wrap"><table className="data-table admin-bookings-table"><thead><tr><th>Reference</th><th>Customer</th><th>Email</th><th>Event</th><th>Tickets</th><th>Amount</th><th>Booked on</th><th>Status</th></tr></thead><tbody>{loading?<tr><td colSpan={8}>Loading bookings...</td></tr>:rows.length?rows.map(booking=><tr key={booking._id}><td>{booking.bookingReference}</td><td>{booking.user?.name||"Customer"}</td><td>{booking.user?.email||"—"}</td><td>{booking.event?.name||"Event"}</td><td>{booking.tickets}</td><td>{rupees(booking.totalPrice)}</td><td>{dateText(booking.bookingDate)}</td><td><span className={`status status-${booking.status.toLowerCase()}`}>{booking.status}</span></td></tr>):<tr><td colSpan={8}>No bookings match these filters.</td></tr>}</tbody></table></div><div className="admin-pagination"><span>{total.toLocaleString("en-IN")} bookings · Page {page} of {Math.max(pages,1)}</span><div><button className="btn btn-secondary" type="button" onClick={()=>setPage(current=>Math.max(1,current-1))} disabled={page<=1||loading}>Previous</button><button className="btn btn-secondary" type="button" onClick={()=>setPage(current=>Math.min(pages,current+1))} disabled={page>=pages||loading}>Next</button></div></div></section></div></AdminLayout>
}
function AdminProfile(){
 const user=currentAdmin();
 const [name,setName]=useState(user?.name||"");
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 const [saving,setSaving]=useState(false);
 const submit=async(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  setError("");
  setSuccess("");
  setSaving(true);
  try{
   const result=await api("/admin/profile",{method:"PUT",body:JSON.stringify({name:name.trim()})}) as {user:{name:string;email:string;role:string}};
   localStorage.setItem("tickora_admin_user",JSON.stringify(result.user));
   setName(result.user.name);
   setSuccess("Username updated successfully.");
   window.dispatchEvent(new Event("tickora-admin-user-updated"));
  }catch(requestError){
   setError(requestError instanceof Error?requestError.message:"Unable to update your username.");
  }finally{
   setSaving(false);
  }
 };
 return <AdminLayout><div className="admin-profile-page"><div className="section-heading"><div><h1 style={{margin:0}}>Admin profile</h1><p>Update your administrator account details</p></div></div>{error&&<p role="alert" className="admin-error">{error}</p>}{success&&<p role="status" className="admin-profile-success">{success}</p>}<form className="panel admin-profile-card" onSubmit={submit}><div className="form-field"><label htmlFor="admin-username">Full name / username</label><input id="admin-username" name="name" value={name} onChange={event=>setName(event.target.value)} minLength={2} maxLength={80} required/></div><div className="form-field"><label htmlFor="admin-email">Email address</label><input id="admin-email" value={user?.email||""} readOnly/></div><div className="admin-profile-role"><CircleUserRound size={18}/><span>Administrator access</span></div><button className="btn btn-primary" type="submit" disabled={saving}>{saving?"Saving...":"Save changes"}</button></form></div></AdminLayout>
}

function RequireAdmin({children}:{children:React.ReactNode}){const location=useLocation();let adminUser:Record<string,unknown>|null=null;try{adminUser=JSON.parse(localStorage.getItem("tickora_admin_user")||"null");if(!localStorage.getItem("tickora_admin_token")&&JSON.parse(localStorage.getItem("tickora_user")||"null")?.role==="ADMIN"&&localStorage.getItem("tickora_token")){adminUser=JSON.parse(localStorage.getItem("tickora_user")||"null");localStorage.setItem("tickora_admin_user",JSON.stringify(adminUser));localStorage.setItem("tickora_admin_token",localStorage.getItem("tickora_token")||"")}}catch{adminUser=null}if(!localStorage.getItem("tickora_admin_token")||adminUser?.role!=="ADMIN")return <Navigate to="/admin/login" replace state={{from:location.pathname}}/>;return <>{children}</>}
function ScrollToTop(){const {pathname}=useLocation();useEffect(()=>{window.scrollTo(0,0)},[pathname]);return null}

export default function App(){return <BrowserRouter><ScrollToTop/><Routes><Route path="/" element={<Home/>}/><Route path="/events" element={<EventsPage/>}/><Route path="/events/:id" element={<EventDetails/>}/><Route path="/checkout/:id" element={<Checkout/>}/><Route path="/booking-success/:id" element={<BookingSuccess/>}/><Route path="/login" element={<AuthPage/>}/><Route path="/register" element={<AuthPage register/>}/><Route path="/my-bookings" element={<MyBookings/>}/><Route path="/profile" element={<Profile/>}/><Route path="/admin/login" element={<AdminLogin/>}/><Route path="/admin/dashboard" element={<RequireAdmin><AdminDashboard/></RequireAdmin>}/><Route path="/admin/events" element={<RequireAdmin><AdminEvents/></RequireAdmin>}/><Route path="/admin/events/create" element={<RequireAdmin><EventForm/></RequireAdmin>}/><Route path="/admin/events/:id/edit" element={<RequireAdmin><EventForm/></RequireAdmin>}/><Route path="/admin/bookings" element={<RequireAdmin><AdminBookings/></RequireAdmin>}/><Route path="/admin/profile" element={<RequireAdmin><AdminProfile/></RequireAdmin>}/></Routes></BrowserRouter>}
