package com.giveday.seed;

import java.util.List;

/**
 * The fictional content the demo dataset is built from.
 *
 * <p>Kept separate from the generator so the data is easy to read and extend. Everything
 * here is invented: no real organisation, person or residential address appears.
 */
final class DemoCatalogue {

    private DemoCatalogue() {
    }

    /** A UK town with realistic coordinates, used to spread the demo across the country. */
    record Town(String name, double latitude, double longitude, String postcodeArea) {
    }

    static final List<Town> TOWNS = List.of(
            new Town("London", 51.5074, -0.1278, "EC1"),
            new Town("Manchester", 53.4808, -2.2426, "M1"),
            new Town("Birmingham", 52.4862, -1.8904, "B1"),
            new Town("Bristol", 51.4545, -2.5879, "BS1"),
            new Town("Leeds", 53.8008, -1.5491, "LS1"),
            new Town("Liverpool", 53.4084, -2.9916, "L1"),
            new Town("Sheffield", 53.3811, -1.4701, "S1"),
            new Town("Nottingham", 52.9548, -1.1581, "NG1"),
            new Town("Cardiff", 51.4816, -3.1791, "CF10"),
            new Town("Edinburgh", 55.9533, -3.1883, "EH1"),
            new Town("Glasgow", 55.8642, -4.2518, "G1"),
            new Town("Newcastle upon Tyne", 54.9783, -1.6178, "NE1"),
            new Town("Leicester", 52.6369, -1.1398, "LE1"),
            new Town("Brighton", 50.8225, -0.1372, "BN1"),
            new Town("York", 53.9600, -1.0873, "YO1"));

    /** Invented organisation names, paired with the kind of work they do. */
    static final List<String> ORGANISATION_NAMES = List.of(
            "Riverbank Conservation Trust",
            "Hollow Lane Community Garden",
            "Northgate Food Bank",
            "Brightside Animal Sanctuary",
            "Canalside Restoration Group",
            "Elmwood Elderly Befriending",
            "The Warm Welcome Project",
            "Greenfields Tree Partnership",
            "Harbour Lights Homeless Outreach",
            "Stepping Stones Youth Mentoring",
            "Silverbirch Community Centre",
            "Open Doors Refugee Support",
            "The Repair Shed",
            "Meadowvale Wildlife Group",
            "City Kitchen Collective",
            "Bramble Hill Allotments",
            "Lantern Digital Skills",
            "Fairview Family Support",
            "The Cycle Reuse Project",
            "Kingsway Community Library",
            "Shoreline Beach Care",
            "Willow Court Day Centre",
            "Second Chance Furniture",
            "The Growing Together Network",
            "Parkside Sports Foundation");

    /** A demo opportunity template: what it is, and the flavour of the listing. */
    record OpportunityTemplate(
            String title,
            String summary,
            String description,
            String whatYouWillDo,
            String impact,
            String activityCode,
            String causeCode,
            String physicalLevel,
            String environment,
            boolean corporateFriendly,
            boolean wheelchairAccessible,
            int minGroup,
            int maxGroup) {
    }

    static final List<OpportunityTemplate> TEMPLATES = List.of(
            new OpportunityTemplate(
                    "Community garden morning",
                    "Help us keep the community garden thriving - no experience needed.",
                    "Our community garden feeds around forty households a week and is run entirely by "
                            + "volunteers. Sessions are relaxed and sociable, and there is always a cup of "
                            + "tea going. Beds are raised, so much of the work can be done standing or seated.",
                    "Weeding, planting seasonal crops, watering, turning the compost and harvesting "
                            + "whatever is ready. A volunteer coordinator will show you what needs doing.",
                    "Produce from the garden goes straight to local families and to the food bank next door.",
                    "GARDENING", "COMMUNITY", "LIGHT", "OUTDOOR", true, true, 1, 12),

            new OpportunityTemplate(
                    "Canal clean-up day",
                    "Pull litter and debris out of the canal and towpath with a friendly crew.",
                    "The stretch of canal we look after collects a surprising amount of rubbish. We work "
                            + "in pairs from the towpath with litter pickers and grabbers, and a smaller trained "
                            + "team works from the water. Waders, gloves and hi-vis are all provided.",
                    "Litter picking along the towpath, sorting recyclable material, and helping load the "
                            + "skip at the end of the session.",
                    "Last year volunteers removed over three tonnes of waste from this stretch alone.",
                    "ENVIRONMENTAL_CLEANUP", "ENVIRONMENT", "MODERATE", "OUTDOOR", true, false, 2, 20),

            new OpportunityTemplate(
                    "Food bank sorting and packing",
                    "Sort donations and pack parcels for families in the area.",
                    "Donations arrive in bulk and need checking, date-sorting and packing into balanced "
                            + "parcels. It is indoor, warm work with a good atmosphere, and it is one of the "
                            + "most directly useful things you can do with three hours.",
                    "Checking dates, sorting items into categories, packing standard parcels and "
                            + "restocking the shelves.",
                    "Every session packs roughly ninety parcels, which is a week of meals for ninety households.",
                    "FOOD_BANK", "FOOD_INSECURITY", "LIGHT", "INDOOR", true, true, 1, 10),

            new OpportunityTemplate(
                    "Animal shelter care assistant",
                    "Walk dogs, socialise cats and help keep the shelter running.",
                    "Our shelter houses around sixty animals at any time. Volunteers are essential for "
                            + "giving each animal proper attention. A short induction covers handling and "
                            + "safety before your first session.",
                    "Dog walking, cat socialising, cleaning pens, preparing food and helping with laundry.",
                    "Animals that get regular human contact are noticeably quicker to rehome.",
                    "ANIMALS", "ANIMALS", "MODERATE", "MIXED", false, false, 1, 6),

            new OpportunityTemplate(
                    "Warehouse packing session",
                    "A high-energy session packing and palletising donated goods.",
                    "Our warehouse receives pallets of donated stock that has to be broken down, sorted "
                            + "and repacked for distribution to partner charities. It suits a workplace team "
                            + "well because the work splits neatly into stations.",
                    "Unloading, sorting by category, repacking into distribution boxes and labelling pallets.",
                    "One team session typically prepares enough stock for a fortnight of distribution.",
                    "LOGISTICS", "POVERTY", "DEMANDING", "INDOOR", true, false, 4, 24),

            new OpportunityTemplate(
                    "Elderly befriending afternoon",
                    "Spend an afternoon in conversation with older residents.",
                    "Many of our residents go days without a proper conversation. This is simple, "
                            + "unhurried company: tea, a chat, a game of cards, sometimes a walk in the garden. "
                            + "A DBS check is required and we arrange it for you.",
                    "One-to-one conversation, playing games, reading aloud, or simply sitting with someone.",
                    "Residents who see a regular befriender report markedly lower loneliness.",
                    "BEFRIENDING", "SOCIAL_ISOLATION", "LIGHT", "INDOOR", false, true, 1, 4),

            new OpportunityTemplate(
                    "Charity event set-up crew",
                    "Help build the site for our annual fundraising day.",
                    "The day before the event we turn an empty field into a working site: gazebos, "
                            + "signage, stalls, fencing and a stage. It is a long day but a genuinely enjoyable one, "
                            + "and lunch is provided.",
                    "Putting up gazebos and signage, setting out stalls, moving equipment and marking out the site.",
                    "The event raises around a third of our annual running costs.",
                    "EVENTS", "COMMUNITY", "DEMANDING", "OUTDOOR", true, false, 4, 30),

            new OpportunityTemplate(
                    "Community centre painting",
                    "Give our main hall the redecoration it badly needs.",
                    "The hall is used by eleven different groups every week and has not been painted in "
                            + "nine years. All materials, brushes and dust sheets are provided. No decorating "
                            + "experience needed, just a willingness to be careful with the edges.",
                    "Masking, undercoating, rolling walls and cleaning up. Someone experienced will handle "
                            + "the cutting in if nobody fancies it.",
                    "A bright, clean hall makes a real difference to the groups who use it daily.",
                    "PAINTING_DECORATING", "COMMUNITY", "MODERATE", "INDOOR", true, true, 2, 10),

            new OpportunityTemplate(
                    "Tree planting morning",
                    "Plant native saplings on the new community woodland site.",
                    "We are establishing six hectares of native broadleaf woodland. Planting happens "
                            + "between November and March. Spades and guards are provided; sturdy boots and "
                            + "warm layers are on you.",
                    "Planting saplings, fitting tree guards and stakes, and recording what went where.",
                    "Each session puts roughly four hundred trees in the ground.",
                    "CONSERVATION", "ENVIRONMENT", "DEMANDING", "OUTDOOR", true, false, 2, 25),

            new OpportunityTemplate(
                    "Nature reserve habitat work",
                    "Practical conservation work on a managed wetland reserve.",
                    "Scrub clearance, path maintenance and pond management keep the reserve suitable for "
                            + "breeding wading birds. Tools and training are provided, and the warden works "
                            + "alongside the group throughout.",
                    "Clearing encroaching scrub, repairing boardwalk, cutting back paths and managing reed beds.",
                    "The reserve supports eight species on the national conservation red list.",
                    "CONSERVATION", "ENVIRONMENT", "DEMANDING", "OUTDOOR", true, false, 3, 15),

            new OpportunityTemplate(
                    "Youth mentoring session",
                    "Support a young person with coursework, confidence and next steps.",
                    "Mentors meet the same young person weekly for a term. Full training and a DBS check "
                            + "are provided before you start. The commitment matters more than any particular "
                            + "expertise.",
                    "One-to-one mentoring, help with coursework and applications, and general encouragement.",
                    "Mentored young people are significantly more likely to stay in education or training.",
                    "MENTORING", "YOUNG_PEOPLE", "LIGHT", "INDOOR", false, true, 1, 3),

            new OpportunityTemplate(
                    "Digital skills drop-in",
                    "Help people get comfortable with phones, email and online forms.",
                    "Our drop-in helps mostly older residents with the everyday digital tasks that have "
                            + "quietly become compulsory. You need patience rather than technical depth, and we "
                            + "will brief you on the common questions.",
                    "Sitting with someone at a laptop or phone, walking through email, online banking, "
                            + "NHS apps and council forms.",
                    "Most people leave able to do the thing that was blocking them.",
                    "DIGITAL_TECHNOLOGY", "EDUCATION", "LIGHT", "INDOOR", true, true, 1, 6),

            new OpportunityTemplate(
                    "Office and administration support",
                    "Back-office help that frees our small team to do frontline work.",
                    "Data entry, filing, updating records and preparing mailings. Unglamorous, genuinely "
                            + "useful, and perfect if you would rather work quietly. Can be done remotely for "
                            + "some tasks.",
                    "Entering donation records, updating the contacts database, preparing mailings and "
                            + "filing paperwork.",
                    "Every hour here is an hour our caseworkers get back.",
                    "ADMINISTRATION", "COMMUNITY", "LIGHT", "INDOOR", true, true, 1, 4),

            new OpportunityTemplate(
                    "Homeless outreach support",
                    "Join an experienced team on an early evening outreach walk.",
                    "Outreach teams go out in pairs with hot drinks, food and information about services. "
                            + "You will always be paired with an experienced worker. A briefing and DBS check "
                            + "are required.",
                    "Handing out hot drinks and food, listening, and passing on information about "
                            + "available services and beds.",
                    "Outreach contact is often the first step towards someone accepting accommodation.",
                    "HOMELESSNESS_SUPPORT", "HOMELESSNESS", "MODERATE", "OUTDOOR", false, false, 2, 8),

            new OpportunityTemplate(
                    "Community meal preparation",
                    "Cook and serve a free hot meal for anyone who turns up.",
                    "Every week we serve a proper sit-down meal to around eighty people, no questions "
                            + "asked. The kitchen is well equipped and led by a trained cook. Food hygiene "
                            + "basics are covered on arrival.",
                    "Preparing vegetables, cooking, plating, serving and washing up. Also sitting and "
                            + "eating with guests, which matters as much as the cooking.",
                    "For many guests it is the only hot meal and the only company they get that week.",
                    "FOOD_DISTRIBUTION", "FOOD_INSECURITY", "MODERATE", "INDOOR", true, true, 2, 12),

            new OpportunityTemplate(
                    "Remote fundraising research",
                    "Research grant opportunities from wherever you are.",
                    "We need help identifying trusts and foundations whose criteria match our work. "
                            + "Entirely remote, done at your own pace within the week, with a short video call "
                            + "to brief you at the start.",
                    "Searching funder databases, checking eligibility criteria and summarising promising "
                            + "leads on a shared sheet.",
                    "Good research directly translates into successful grant applications.",
                    "FUNDRAISING", "COMMUNITY", "LIGHT", "REMOTE", true, true, 1, 3),

            new OpportunityTemplate(
                    "Bike workshop repair session",
                    "Refurbish donated bicycles for people who need transport.",
                    "Donated bikes come in needing anything from a tune-up to a full strip-down. "
                            + "Experienced mechanics work alongside beginners, so it is also a good way to "
                            + "learn. Tools and stands provided.",
                    "Stripping, cleaning, replacing worn parts, truing wheels and safety-checking "
                            + "finished bikes.",
                    "A working bike is often what makes a job or a college place practical.",
                    "DIY", "POVERTY", "MODERATE", "INDOOR", true, false, 1, 8),

            new OpportunityTemplate(
                    "Beach clean and survey",
                    "Clean the shoreline and record what you find for national data.",
                    "As well as clearing litter we record what we collect, which feeds into national "
                            + "marine pollution data. Grabbers, bags and recording sheets provided. Check the "
                            + "tide times we send with your confirmation.",
                    "Collecting and sorting litter, recording categories on survey sheets, and weighing "
                            + "the haul at the end.",
                    "The survey data is used in national campaigning on single-use plastics.",
                    "ENVIRONMENTAL_CLEANUP", "ENVIRONMENT", "MODERATE", "OUTDOOR", true, false, 2, 30),

            new OpportunityTemplate(
                    "Refugee welcome conversation club",
                    "Informal English conversation practice over tea and biscuits.",
                    "Not a language class: just relaxed conversation so people can practise English with "
                            + "a friendly native speaker. No teaching qualification needed. A short induction "
                            + "covers the basics of being helpful rather than corrective.",
                    "Sitting with a small group, chatting about everyday topics, and gently helping with "
                            + "vocabulary and confidence.",
                    "Confidence in everyday English is the single biggest barrier our members describe.",
                    "BEFRIENDING", "REFUGEES", "LIGHT", "INDOOR", true, true, 1, 6),

            new OpportunityTemplate(
                    "Pro bono skills clinic",
                    "Offer an hour of professional advice to small charities.",
                    "Small charities rarely have in-house legal, finance, HR or marketing expertise. Our "
                            + "clinic pairs professionals with organisations that have a specific question. "
                            + "Sessions are one hour, and can be remote.",
                    "A structured one-hour advice session with one organisation, plus brief written "
                            + "notes afterwards.",
                    "An hour of the right expertise often unblocks something that has stalled for months.",
                    "PROFESSIONAL_SKILLS", "COMMUNITY", "LIGHT", "REMOTE", true, true, 1, 2));

    /** Realistic first and last names for demo accounts. All invented pairings. */
    static final List<String> FIRST_NAMES = List.of(
            "Amelia", "Noah", "Priya", "Oliver", "Aisha", "Jack", "Sofia", "Harry", "Zara", "George",
            "Maya", "Leo", "Grace", "Adam", "Chloe", "Samuel", "Nadia", "Thomas", "Esme", "Daniel",
            "Freya", "Idris", "Ruth", "Callum", "Leila", "Ethan", "Bethan", "Omar", "Iris", "Rory",
            "Hannah", "Kwame", "Martha", "Finlay", "Anya", "Joseph", "Sian", "Marcus", "Elena", "Dylan");

    static final List<String> LAST_NAMES = List.of(
            "Whitfield", "Okonkwo", "Marsden", "Patel", "Kowalski", "Hargreaves", "Nakamura", "Bramley",
            "Ferreira", "Dunmore", "Ashworth", "Sinclair", "Abidi", "Trelawney", "Nowak", "Fairbairn",
            "Costa", "Waverley", "Haruna", "Pemberton", "Larkin", "Osei", "Redmayne", "Ivanova",
            "Fletcher", "Bashir", "Thornbury", "Mwangi", "Calloway", "Rosenthal", "Ackroyd", "Diallo",
            "Sherwood", "Petrov", "Langley", "Adeyemi", "Cavendish", "Ruiz", "Blackwood", "Novak");

    /** Company names used on workplace-team bookings and availability posts. */
    static final List<String> COMPANY_NAMES = List.of(
            "Meridian Analytics", "Northwind Logistics", "Bluegate Software", "Carrow & Finch",
            "Halcyon Insurance", "Peak Ridge Consulting", "Verity Legal", "Ashfield Engineering",
            "Lumen Design Studio", "Cobalt Financial");

    static final List<String> TEAM_NAMES = List.of(
            "Platform team", "Customer operations", "Finance team", "Graduate cohort",
            "Marketing team", "Engineering guild", "Leadership team", "Support desk");

    /** Opening lines for demo conversations, so message threads read plausibly. */
    static final List<String> VOLUNTEER_MESSAGES = List.of(
            "Hello, there are three of us from work and we would love to join. Is parking available on site?",
            "Hi, is this suitable for someone with limited mobility? Happy to help with seated tasks.",
            "We are using our workplace volunteering day and this looks ideal. What should we bring?",
            "Looking forward to it. Is there anywhere nearby to get lunch, or should we bring our own?",
            "Is there a minimum age? My nephew is sixteen and keen to come along with me.");

    static final List<String> ORGANISATION_REPLIES = List.of(
            "Thanks for getting in touch. Yes, there is free parking behind the building, and we will "
                    + "send directions the day before.",
            "Absolutely, we have plenty of seated tasks and the site is step-free throughout.",
            "Brilliant, we will see you then. Just bring warm layers and sturdy shoes; we provide "
                    + "everything else including gloves.",
            "There is a cafe two minutes away, but we also put on tea, coffee and biscuits throughout.",
            "Sixteen is fine as long as he is accompanied. We will note it on the booking.");

    static final List<String> REVIEW_COMMENTS = List.of(
            "Really well organised. We knew exactly what we were doing within five minutes of arriving.",
            "Genuinely useful work and a lovely group of people. We will be back with a bigger team.",
            "The listing was completely accurate, which made planning easy. Good communication beforehand.",
            "A brilliant day. Physically harder than we expected but the team loved it.",
            "Warm welcome, clear instructions and a real sense that we had made a difference.",
            "Well run and friendly. The only thing I would add is somewhere to leave bags.",
            "Perfect for a workplace day. Enough to do for everyone and a proper break for lunch.",
            "Lovely atmosphere and we could see the impact straight away.");

    static final List<String> VOLUNTEER_REPUTATION_COMMENTS = List.of(
            "Arrived on time, worked hard all day and asked good questions. Would welcome back.",
            "Excellent communication beforehand and the team came properly prepared.",
            "Reliable and cheerful throughout. A pleasure to have on site.",
            "Turned up as agreed and stayed to help pack down, which was appreciated.");

    static final List<String> AVAILABILITY_INTROS = List.of(
            "We are a small team looking to use our workplace volunteering day together. Happy to travel "
                    + "and happy to get stuck into something physical.",
            "I have recently retired and have a couple of free mornings a week. I would like something "
                    + "sociable and outdoors if possible.",
            "Group of graduates keen to do something practical as a team. We have no particular skills "
                    + "but plenty of enthusiasm.",
            "I work shifts so weekdays are often free for me. Interested in anything involving animals "
                    + "or conservation.",
            "Looking for regular weekend volunteering close to home. I have a car and can bring tools.",
            "Our department wants to do something together before the end of the financial year. "
                    + "Ideally something we can all take part in regardless of fitness.");

    static final List<String> REPORT_DETAILS = List.of(
            "The dates listed do not seem to be running any more - I turned up and nobody was there.",
            "This listing looks like it has been copied from another organisation's website.",
            "The contact details on this profile do not work and the website does not exist.",
            "The description does not match what actually happens on the day.");
}
