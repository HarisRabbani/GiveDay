-- Reference data. Ids are fixed literals so that demo seeding, tests and any
-- future migration can reference a row without a lookup round-trip.

INSERT INTO physical_level (code, label, description, sort_order) VALUES
    ('LIGHT',     'Light',     'Mostly seated or gentle activity, suitable for most people.', 1),
    ('MODERATE',  'Moderate',  'On your feet for much of the session, some lifting or walking.', 2),
    ('DEMANDING', 'Demanding', 'Physically strenuous work such as digging, carrying or long walks.', 3);

INSERT INTO activity_type (id, code, label, description, sort_order) VALUES
    ('a0000000-0000-4000-8000-000000000001', 'GARDENING',            'Gardening',                'Planting, weeding and general garden maintenance.', 1),
    ('a0000000-0000-4000-8000-000000000002', 'ENVIRONMENTAL_CLEANUP','Environmental clean-up',   'Litter picks, canal and beach cleans.', 2),
    ('a0000000-0000-4000-8000-000000000003', 'CONSERVATION',         'Conservation',             'Habitat management and countryside work.', 3),
    ('a0000000-0000-4000-8000-000000000004', 'ANIMALS',              'Animals',                  'Animal care, walking and shelter support.', 4),
    ('a0000000-0000-4000-8000-000000000005', 'FOOD_DISTRIBUTION',    'Food distribution',        'Preparing and handing out meals or parcels.', 5),
    ('a0000000-0000-4000-8000-000000000006', 'FOOD_BANK',            'Food bank support',        'Sorting, packing and stocking food bank donations.', 6),
    ('a0000000-0000-4000-8000-000000000007', 'EVENTS',               'Events',                   'Setting up, stewarding and running events.', 7),
    ('a0000000-0000-4000-8000-000000000008', 'MENTORING',            'Mentoring',                'Supporting someone with guidance over time.', 8),
    ('a0000000-0000-4000-8000-000000000009', 'BEFRIENDING',          'Befriending',              'Regular friendly contact and companionship.', 9),
    ('a0000000-0000-4000-8000-00000000000a', 'ELDERLY_SUPPORT',      'Elderly support',          'Activities and practical help for older people.', 10),
    ('a0000000-0000-4000-8000-00000000000b', 'HOMELESSNESS_SUPPORT', 'Homelessness support',     'Outreach, shelters and day centre support.', 11),
    ('a0000000-0000-4000-8000-00000000000c', 'ADMINISTRATION',       'Administration',           'Data entry, filing and back office support.', 12),
    ('a0000000-0000-4000-8000-00000000000d', 'PROFESSIONAL_SKILLS',  'Professional skills',      'Pro bono legal, finance, marketing or HR help.', 13),
    ('a0000000-0000-4000-8000-00000000000e', 'DIY',                  'DIY',                      'Repairs, assembly and light construction.', 14),
    ('a0000000-0000-4000-8000-00000000000f', 'PAINTING_DECORATING',  'Painting and decorating',  'Redecorating community spaces.', 15),
    ('a0000000-0000-4000-8000-000000000010', 'FUNDRAISING',          'Fundraising',              'Collections, challenges and fundraising events.', 16),
    ('a0000000-0000-4000-8000-000000000011', 'LOGISTICS',            'Logistics',                'Warehouse, packing, sorting and deliveries.', 17),
    ('a0000000-0000-4000-8000-000000000012', 'DIGITAL_TECHNOLOGY',   'Digital and technology',   'IT support, websites and digital skills teaching.', 18),
    ('a0000000-0000-4000-8000-000000000013', 'REMOTE_SUPPORT',       'Remote support',           'Tasks that can be completed from anywhere.', 19);

INSERT INTO cause_type (id, code, label, description, sort_order) VALUES
    ('c0000000-0000-4000-8000-000000000001', 'ENVIRONMENT',      'Environment',      'Climate, green spaces and biodiversity.', 1),
    ('c0000000-0000-4000-8000-000000000002', 'ANIMALS',          'Animals',          'Animal welfare and rescue.', 2),
    ('c0000000-0000-4000-8000-000000000003', 'HOMELESSNESS',     'Homelessness',     'People sleeping rough or in temporary housing.', 3),
    ('c0000000-0000-4000-8000-000000000004', 'POVERTY',          'Poverty',          'Financial hardship and crisis support.', 4),
    ('c0000000-0000-4000-8000-000000000005', 'FOOD_INSECURITY',  'Food insecurity',  'Access to affordable, nutritious food.', 5),
    ('c0000000-0000-4000-8000-000000000006', 'CHILDREN',         'Children',         'Support for children and families.', 6),
    ('c0000000-0000-4000-8000-000000000007', 'YOUNG_PEOPLE',     'Young people',     'Youth work, training and opportunity.', 7),
    ('c0000000-0000-4000-8000-000000000008', 'ELDERLY',          'Elderly',          'Older people and age-related support.', 8),
    ('c0000000-0000-4000-8000-000000000009', 'DISABILITY',       'Disability',       'Disabled people and accessibility.', 9),
    ('c0000000-0000-4000-8000-00000000000a', 'HEALTH',           'Health',           'Physical health and medical causes.', 10),
    ('c0000000-0000-4000-8000-00000000000b', 'MENTAL_WELLBEING', 'Mental wellbeing', 'Mental health and emotional support.', 11),
    ('c0000000-0000-4000-8000-00000000000c', 'EDUCATION',        'Education',        'Learning, literacy and skills.', 12),
    ('c0000000-0000-4000-8000-00000000000d', 'COMMUNITY',        'Community',        'Local community spaces and cohesion.', 13),
    ('c0000000-0000-4000-8000-00000000000e', 'REFUGEES',         'Refugees',         'Refugees, asylum seekers and new arrivals.', 14),
    ('c0000000-0000-4000-8000-00000000000f', 'SOCIAL_ISOLATION', 'Social isolation', 'Loneliness and reconnecting people.', 15);

INSERT INTO report_reason (code, label, description, sort_order) VALUES
    ('MISLEADING_INFORMATION', 'Misleading information', 'The listing does not reflect reality.', 1),
    ('INAPPROPRIATE_BEHAVIOUR','Inappropriate behaviour','Someone behaved inappropriately.', 2),
    ('SPAM',                   'Spam',                   'Unsolicited or repetitive content.', 3),
    ('FRAUD_SCAM',             'Fraud or scam',          'Appears to be a scam or fraudulent.', 4),
    ('UNSAFE_ACTIVITY',        'Unsafe activity',        'The activity appears unsafe.', 5),
    ('HARASSMENT',             'Harassment',             'Harassing or abusive contact.', 6),
    ('OUTDATED_INFORMATION',   'Outdated information',   'The listing is no longer current.', 7),
    ('OTHER',                  'Other',                  'Something else.', 8);
